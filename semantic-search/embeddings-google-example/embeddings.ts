import { cos_sim, pipeline } from "@huggingface/transformers";
import type {
  FeatureExtractionPipeline,
  ImageFeatureExtractionPipeline,
  Tensor,
} from "@huggingface/transformers";
import { GoogleGenAI } from "@google/genai";
import type { EmbedContentConfig } from "@google/genai";

// Carrega o `.env` quando existir; a variável também pode vir do ambiente.
try {
  process.loadEnvFile();
} catch {
  // `.env` é opcional.
}

/** Vetor de embedding: uma lista de números de ponto flutuante. */
export type Embedding = number[];

/** Origem de imagem aceita pelo pipeline de visão (arquivo local, URL etc.). */
export type ImageSource = string | URL;

const TEXT_MODEL = "Xenova/all-MiniLM-L6-v2";
const IMAGE_MODEL = "Xenova/clip-vit-base-patch32";
const GOOGLE_MODEL = "gemini-embedding-001";

/**
 * Carregar um modelo é caro (download + inicialização). Guardamos a `Promise`
 * do pipeline para reaproveitar a mesma instância em todas as chamadas.
 */
let textPipeline: Promise<FeatureExtractionPipeline> | undefined;
let imagePipeline: Promise<ImageFeatureExtractionPipeline> | undefined;
let googleClient: GoogleGenAI | undefined;

function getTextPipeline(): Promise<FeatureExtractionPipeline> {
  textPipeline ??= pipeline("feature-extraction", TEXT_MODEL, { dtype: "q8" });
  return textPipeline;
}

function getImagePipeline(): Promise<ImageFeatureExtractionPipeline> {
  imagePipeline ??= pipeline("image-feature-extraction", IMAGE_MODEL, {
    dtype: "q8",
  });
  return imagePipeline;
}

function getGoogleClient(): GoogleGenAI {
  if (googleClient) return googleClient;

  const apiKey = process.env.GOOGLE_GEN_AI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Defina a variável de ambiente GOOGLE_GEN_AI_API_KEY para usar os embeddings do Google.",
    );
  }

  googleClient = new GoogleGenAI({ apiKey });
  return googleClient;
}

/** Converte o tensor retornado pelo pipeline em um vetor simples. */
function toEmbedding(tensor: Tensor): Embedding {
  const vectors = tensor.tolist() as Embedding[];
  const vector = vectors[0];

  if (!vector) {
    throw new Error("O pipeline retornou um tensor vazio.");
  }

  return vector;
}

/** Normaliza um vetor para norma L2 = 1. */
function normalizeVector(vector: Embedding): Embedding {
  let sumOfSquares = 0;
  for (const value of vector) {
    sumOfSquares += value * value;
  }

  const norm = Math.sqrt(sumOfSquares);
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

/**
 * Gera embeddings de vários textos com o MiniLM local (384 dimensões).
 * O pipeline já devolve os vetores normalizados (`normalize: true`).
 */
export async function embedTexts(texts: string[]): Promise<Embedding[]> {
  if (texts.length === 0) return [];

  const embedder = await getTextPipeline();
  const output = await embedder(texts, { pooling: "mean", normalize: true });

  return output.tolist() as Embedding[];
}

/** Gera o embedding de um único texto com o MiniLM local. */
export async function embedText(text: string): Promise<Embedding> {
  const [embedding] = await embedTexts([text]);

  if (!embedding) {
    throw new Error("Não foi possível gerar o embedding do texto.");
  }

  return embedding;
}

/**
 * Gera o embedding de uma imagem com o CLIP local (512 dimensões).
 *
 * O pipeline de imagem não aceita `pooling`/`normalize` como o de texto:
 * o CLIP já retorna a saída pooled (`image_embeds`), então normalizamos aqui.
 *
 * Atenção: vetores do CLIP só devem ser comparados com outros vetores do CLIP
 * (imagem × imagem ou imagem × texto do mesmo modelo), nunca com o MiniLM.
 */
export async function embedImage(image: ImageSource): Promise<Embedding> {
  const embedder = await getImagePipeline();
  const output = await embedder(image);

  return normalizeVector(toEmbedding(output));
}

/**
 * Gera embeddings de vários textos com o Google Gemini.
 *
 * O modelo antigo `text-embedding-004` foi desativado em 14/01/2026; o
 * substituto atual é o `gemini-embedding-001` (3072 dimensões por padrão).
 */
export async function embedManyWithGoogle(
  texts: string[],
  config: EmbedContentConfig = {},
): Promise<Embedding[]> {
  if (texts.length === 0) return [];

  const response = await getGoogleClient().models.embedContent({
    model: GOOGLE_MODEL,
    contents: texts,
    config: { taskType: "SEMANTIC_SIMILARITY", ...config },
  });

  const embeddings = response.embeddings;
  if (!embeddings || embeddings.length !== texts.length) {
    throw new Error(
      `Esperava ${texts.length} embeddings, mas recebi ${embeddings?.length ?? 0}.`,
    );
  }

  return embeddings.map((embedding) => {
    const values = embedding.values;
    if (!values) {
      throw new Error("A API do Google retornou um embedding sem valores.");
    }
    return values;
  });
}

/** Gera o embedding de um único texto com o Google Gemini. */
export async function embedWithGoogle(
  text: string,
  config?: EmbedContentConfig,
): Promise<Embedding> {
  const [embedding] = await embedManyWithGoogle([text], config);

  if (!embedding) {
    throw new Error("Não foi possível gerar o embedding do texto no Google.");
  }

  return embedding;
}

/** Similaridade de cosseno entre dois vetores do mesmo modelo. */
export function cosineSimilarity(a: Embedding, b: Embedding): number {
  if (a.length !== b.length) {
    throw new Error(
      `Embeddings com dimensões diferentes (${a.length} e ${b.length}). ` +
        "Compare apenas vetores gerados pelo mesmo modelo.",
    );
  }

  return cos_sim(a, b);
}

const PAIRS = [
  ["olá, tudo bem?", "oi, meu nome é arthur"],
  ["olá, tudo bem?", "eu gosto de pizza"],
  ["olá, tudo bem?", "bom dia, como vai você?"],
] as const;

type Embedder = (texts: string[]) => Promise<Embedding[]>;

async function printSimilarities(label: string, embed: Embedder): Promise<void> {
  const texts = [...new Set(PAIRS.flatMap(([first, second]) => [first, second]))];
  const embeddings = await embed(texts);
  const byText = new Map(
    texts.map((text, index) => [text, embeddings[index]] as const),
  );

  console.log(`\n${label}`);

  for (const [first, second] of PAIRS) {
    const a = byText.get(first);
    const b = byText.get(second);

    if (!a || !b) {
      throw new Error(`Embedding ausente para comparar "${first}" e "${second}".`);
    }

    console.log(
      `  ${cosineSimilarity(a, b).toFixed(4)}  "${first}" ↔ "${second}"`,
    );
  }
}

await printSimilarities(`Hugging Face · ${TEXT_MODEL} (local)`, embedTexts);

if (process.env.GOOGLE_GEN_AI_API_KEY) {
  try {
    await printSimilarities(`Google · ${GOOGLE_MODEL}`, embedManyWithGoogle);
  } catch (error) {
    console.error("\nFalha ao gerar os embeddings do Google:", error);
    process.exitCode = 1;
  }
} else {
  console.warn(
    "\nGOOGLE_GEN_AI_API_KEY não definida; pulando os embeddings do Google.",
  );
}
