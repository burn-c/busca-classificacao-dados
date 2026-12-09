import { pipeline } from "@huggingface/transformers";
import type {
  FeatureExtractionPipeline,
  Tensor,
} from "@huggingface/transformers";
import type { EmbeddingFunction } from "chromadb";

/**
 * Modelo local usado para transformar textos em vetores.
 *
 * O `all-MiniLM-L6-v2` é pequeno, roda em CPU e gera embeddings de 384
 * dimensões. É o mesmo modelo usado nos outros exemplos da trilha.
 */
export const MODEL = "Xenova/all-MiniLM-L6-v2";

/** Dimensão fixa dos vetores gerados pelo modelo acima. */
export const EMBEDDING_DIMENSION = 384;

/**
 * Promise do pipeline do Transformers.js.
 *
 * Guardar a Promise evita carregar o modelo mais de uma vez. O download só
 * acontece na primeira execução; depois o modelo fica no cache local.
 */
let embedderPromise: Promise<FeatureExtractionPipeline> | undefined;

/**
 * Retorna o pipeline de extração de features, criando-o na primeira chamada.
 *
 * `dtype: "q8"` usa a versão quantizada em 8 bits: menor e mais rápida, com
 * perda pequena de qualidade.
 *
 * @returns Pipeline pronto para gerar embeddings.
 */
function getEmbedder(): Promise<FeatureExtractionPipeline> {
  embedderPromise ??= pipeline("feature-extraction", MODEL, { dtype: "q8" });
  return embedderPromise;
}

/**
 * Verifica se um valor é uma lista de números.
 *
 * `Tensor.tolist()` é tipado como `any[]` porque um tensor pode ter qualquer
 * quantidade de dimensões. Validamos o formato antes de confiar no valor.
 *
 * @param value Valor a ser validado.
 * @returns `true` se todos os itens forem números.
 */
function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "number")
  );
}

/**
 * Converte a saída do pipeline em uma lista de vetores.
 *
 * Para um lote de textos, o tensor tem formato `[quantidade, dimensões]`.
 * Cada linha vira um embedding.
 *
 * @param tensor Tensor retornado pelo pipeline.
 * @returns Um vetor por texto enviado.
 * @throws Se o tensor estiver vazio ou em formato inesperado.
 */
function toEmbeddings(tensor: Tensor): number[][] {
  const rows: unknown = tensor.tolist();

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("O pipeline retornou um tensor vazio.");
  }

  return rows.map((row, index) => {
    if (!isNumberArray(row)) {
      throw new Error(`Formato inesperado no embedding de índice ${index}.`);
    }

    return row;
  });
}

/**
 * Gera embeddings para vários textos.
 *
 * - `pooling: "mean"` combina os tokens em um vetor único.
 * - `normalize: true` aplica norma L2 = 1, o que combina com similaridade de
 *   cosseno.
 * - Enviar um lote inteiro é bem mais rápido do que chamar um por um.
 *
 * @param texts Textos que serão convertidos em vetores.
 * @returns Embeddings na mesma ordem dos textos.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const embedder = await getEmbedder();
  const output = await embedder(texts, { pooling: "mean", normalize: true });

  return toEmbeddings(output);
}

/**
 * Função de embedding compatível com o ChromaDB.
 *
 * Permite que consultas com `queryTexts` usem o mesmo modelo do loader. Basta
 * passar esta função ao obter a coleção no cliente do Chroma.
 */
export const embeddingFunction: EmbeddingFunction = {
  name: "local-minilm-l6-v2",
  generate: embedTexts,
  defaultSpace: () => "cosine",
};
