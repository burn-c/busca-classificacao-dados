import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import csv from "csv-parser";
import { pipeline } from "@huggingface/transformers";
import type {
  FeatureExtractionPipeline,
  Tensor,
} from "@huggingface/transformers";
import { ChromaClient } from "chromadb";
import type {
  Collection,
  EmbeddingFunction,
  Metadata,
} from "chromadb";

/**
 * Modelo local usado para transformar as sinopses em vetores.
 *
 * O `all-MiniLM-L6-v2` é pequeno, roda em CPU e gera embeddings de 384
 * dimensões. É o mesmo modelo usado nos outros exemplos da trilha.
 */
const MODEL = "Xenova/all-MiniLM-L6-v2";

/** Dimensão fixa dos vetores gerados pelo modelo acima. */
const EMBEDDING_DIMENSION = 384;

/** Caminho do dataset, resolvido a partir desta pasta. */
const CSV_PATH = resolve(import.meta.dirname, "mpst_full_data.csv");

/** Nome padrão da coleção no ChromaDB. */
const DEFAULT_COLLECTION = "mpst_movies";

/** Quantidade de filmes enviados por lote para o Chroma. */
const DEFAULT_BATCH_SIZE = 100;

/**
 * Quantidade máxima de filmes carregados nesta execução.
 *
 * O dataset completo tem milhares de sinopses; processar tudo de uma vez
 * pode demorar bastante. Use `MAX_MOVIES=0` para carregar o arquivo inteiro.
 */
const DEFAULT_MAX_MOVIES = 500;

/** Linha bruta lida do CSV, com todas as colunas como texto. */
interface CsvMovieRow {
  imdb_id?: string;
  title?: string;
  plot_synopsis?: string;
  tags?: string;
  split?: string;
  synopsis_source?: string;
}

/** Registro já normalizado, pronto para virar embedding e ir ao Chroma. */
interface MovieRecord {
  id: string;
  document: string;
  metadata: Metadata;
}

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
async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const embedder = await getEmbedder();
  const output = await embedder(texts, { pooling: "mean", normalize: true });

  return toEmbeddings(output);
}

/**
 * Função de embedding compatível com o ChromaDB.
 *
 * O loader gera os vetores manualmente para controlar os lotes, mas informar
 * essa função à coleção permite que consultas com `queryTexts` funcionem no
 * futuro (desde que a mesma função seja passada ao obter a coleção).
 */
const embeddingFunction: EmbeddingFunction = {
  name: "local-minilm-l6-v2",
  generate: embedTexts,
  defaultSpace: () => "cosine",
};

/**
 * Lê uma variável de ambiente numérica.
 *
 * @param name Nome da variável (ex.: `BATCH_SIZE`).
 * @param fallback Valor usado quando a variável não existe ou é inválida.
 * @param min Valor mínimo aceito.
 * @returns Número inteiro válido.
 */
function readIntEnv(name: string, fallback: number, min: number): number {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === "") return fallback;

  const value = Number.parseInt(raw, 10);

  if (Number.isNaN(value) || value < min) {
    console.warn(
      `Valor inválido para ${name}="${raw}"; usando ${fallback}.`,
    );
    return fallback;
  }

  return value;
}

/**
 * Cria o cliente do ChromaDB a partir de `CHROMA_URL`.
 *
 * O padrão é `http://localhost:8000`, que é o endereço usado pelo servidor
 * local do Chroma. A URL permite trocar host, porta ou HTTPS sem alterar o
 * código.
 *
 * @returns Cliente configurado.
 */
function createChromaClient(): ChromaClient {
  const rawUrl = process.env.CHROMA_URL ?? "http://localhost:8000";
  const url = new URL(rawUrl);
  const port = url.port
    ? Number.parseInt(url.port, 10)
    : url.protocol === "https:"
      ? 443
      : 8000;

  return new ChromaClient({
    host: url.hostname,
    port,
    ssl: url.protocol === "https:",
  });
}

/**
 * Normaliza os campos de tags do CSV.
 *
 * No dataset, `tags` é uma string separada por vírgulas. Guardamos uma string
 * normalizada nos metadados porque ela é filtrável e não depende de suporte a
 * arrays no servidor do Chroma.
 *
 * @param rawTags Valor bruto da coluna `tags`.
 * @returns Tags separadas por vírgula e espaço.
 */
function normalizeTags(rawTags: string | undefined): string {
  return (rawTags ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
    .join(", ");
}

/**
 * Converte uma linha do CSV em um registro do Chroma.
 *
 * O embedding é gerado a partir de `title + sinopse`, e não apenas da sinopse,
 * para dar mais contexto ao modelo. O texto completo também é salvo em
 * `documents`, permitindo recuperá-lo nas buscas.
 *
 * @param row Linha bruta do CSV.
 * @param rowNumber Número da linha, usado para gerar um ID quando o IMDB ID
 *   estiver ausente.
 * @returns Registro válido ou `null` se faltar título/sinopse.
 */
function toMovieRecord(
  row: CsvMovieRow,
  rowNumber: number,
): MovieRecord | null {
  const title = row.title?.trim();
  const synopsis = row.plot_synopsis?.trim();

  if (!title || !synopsis) return null;

  const imdbId = row.imdb_id?.trim() || `mpst-${rowNumber}`;

  return {
    id: imdbId,
    document: `${title}. ${synopsis}`,
    metadata: {
      title,
      imdbId,
      tags: normalizeTags(row.tags),
      split: row.split?.trim() ?? "",
      synopsisSource: row.synopsis_source?.trim() ?? "",
    },
  };
}

/**
 * Garante que a coleção existente usa a mesma dimensão do modelo atual.
 *
 * O Chroma define a dimensão na primeira inserção. Se a coleção tiver sido
 * criada com outro modelo (ou com os vetores fictícios de 3 dimensões do
 * exemplo antigo), inserir vetores de 384 dimensões falharia. Assim damos uma
 * mensagem clara antes de começar.
 *
 * @param collection Coleção que será usada.
 * @throws Se houver registros com dimensão diferente de 384.
 */
async function ensureCompatibleCollection(
  collection: Collection,
): Promise<void> {
  if ((await collection.count()) === 0) return;

  const sample = await collection.get({
    limit: 1,
    include: ["embeddings"],
  });
  const existingDimension = sample.embeddings?.[0]?.length;

  if (!existingDimension || existingDimension === EMBEDDING_DIMENSION) return;

  throw new Error(
    `A coleção "${collection.name}" já tem embeddings de ${existingDimension} dimensões, ` +
      `mas ${MODEL} gera ${EMBEDDING_DIMENSION}. ` +
      "Use COLLECTION_NAME=outro-nome ou apague a coleção atual.",
  );
}

/**
 * Gera os embeddings de um lote e grava no ChromaDB.
 *
 * Usamos `upsert` em vez de `add` para que a carga seja **idempotente**: rodar
 * o script várias vezes atualiza os mesmos IDs em vez de gerar conflito.
 *
 * @param collection Coleção de destino.
 * @param batch Filmes que serão gravados.
 * @param batchNumber Número do lote, apenas para o log.
 * @param loadedBefore Quantidade já gravada antes deste lote.
 */
async function flushBatch(
  collection: Collection,
  batch: MovieRecord[],
  batchNumber: number,
  loadedBefore: number,
): Promise<void> {
  const documents = batch.map((record) => record.document);
  const embeddings = await embedTexts(documents);

  if (embeddings.length !== batch.length) {
    throw new Error(
      `Esperava ${batch.length} embeddings, mas recebi ${embeddings.length}.`,
    );
  }

  await collection.upsert({
    ids: batch.map((record) => record.id),
    documents,
    metadatas: batch.map((record) => record.metadata),
    embeddings,
  });

  const loaded = loadedBefore + batch.length;
  console.log(`  lote ${batchNumber}: ${batch.length} filmes (${loaded} no total)`);
}

/**
 * Executa a carga completa: lê o CSV, gera embeddings em lotes e grava no
 * ChromaDB.
 *
 * O CSV é lido em **stream**, então o arquivo inteiro não precisa caber na
 * memória. A cada `BATCH_SIZE` filmes, o lote é enviado ao Chroma.
 */
async function main(): Promise<void> {
  if (!existsSync(CSV_PATH)) {
    throw new Error(
      `Dataset não encontrado em ${CSV_PATH}. ` +
        "Baixe o MPST no Kaggle e coloque o CSV nessa pasta.",
    );
  }

  const collectionName =
    (process.env.COLLECTION_NAME ?? "").trim() || DEFAULT_COLLECTION;
  const batchSize = readIntEnv("BATCH_SIZE", DEFAULT_BATCH_SIZE, 1);
  const maxMovies = readIntEnv("MAX_MOVIES", DEFAULT_MAX_MOVIES, 0);

  console.log(`Modelo: ${MODEL} (${EMBEDDING_DIMENSION} dimensões)`);
  console.log(`Dataset: ${CSV_PATH}`);
  console.log(`Coleção: ${collectionName}`);
  console.log(
    `Limite: ${maxMovies === 0 ? "todos os filmes" : `${maxMovies} filmes`}`,
  );
  console.log(`Lote: ${batchSize} filmes\n`);

  const client = createChromaClient();
  const collection = await client.getOrCreateCollection({
    name: collectionName,
    embeddingFunction,
  });

  await ensureCompatibleCollection(collection);

  const parser = createReadStream(CSV_PATH).pipe(csv());

  let batch: MovieRecord[] = [];
  let batchNumber = 0;
  let accepted = 0;
  let loaded = 0;
  let skipped = 0;
  let rowNumber = 0;

  for await (const rawRow of parser) {
    rowNumber++;

    // Para antes de ler o restante quando o limite já foi atingido.
    if (maxMovies > 0 && accepted >= maxMovies) break;

    const record = toMovieRecord(rawRow as CsvMovieRow, rowNumber);

    if (!record) {
      skipped++;
      continue;
    }

    batch.push(record);
    accepted++;

    if (batch.length >= batchSize) {
      batchNumber++;
      await flushBatch(collection, batch, batchNumber, loaded);
      loaded += batch.length;
      batch = [];
    }
  }

  if (batch.length > 0) {
    batchNumber++;
    await flushBatch(collection, batch, batchNumber, loaded);
    loaded += batch.length;
  }

  const total = await collection.count();

  console.log(`\nConcluído: ${loaded} filmes enviados.`);
  if (skipped > 0) {
    console.log(`${skipped} linhas foram ignoradas por falta de título/sinopse.`);
  }
  console.log(`Total na coleção "${collectionName}": ${total}.`);
}

try {
  await main();
} catch (error) {
  console.error("\nFalha ao carregar os dados:", error);
  process.exitCode = 1;
}
