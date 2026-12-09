import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cos_sim, pipeline } from "@huggingface/transformers";
import type {
  FeatureExtractionPipeline,
  Tensor,
} from "@huggingface/transformers";

/**
 * Vetor de embedding: uma lista de números de ponto flutuante.
 *
 * Cada texto ou imagem vira um ponto em um espaço vetorial. Textos com
 * significados parecidos tendem a ficar próximos nesse espaço.
 */
export type Embedding = number[];

/** Dados básicos de um filme, exatamente como aparecem em `movies.json`. */
export interface Movie {
  /** Identificador único do filme no catálogo. */
  id: number;
  /** Título usado para exibir e indexar o filme. */
  title: string;
  /** Ano de lançamento. */
  year: number;
  /** Gêneros do filme (ex.: `["Sci-Fi", "Drama"]`). */
  genres: string[];
  /** Sinopse curta em linguagem natural. */
  description: string;
}

/**
 * Filme já indexado: os dados originais + o vetor gerado pelo modelo.
 *
 * Manter o embedding junto do filme evita recalcular tudo a cada busca.
 */
export interface IndexedMovie extends Movie {
  embedding: Embedding;
}

/** Resultado da busca: o filme e a similaridade dele com a consulta. */
export interface RankedMovie {
  movie: IndexedMovie;
  score: number;
}

/**
 * Motor de busca em memória.
 *
 * A interface esconde os detalhes de indexação: quem consome só precisa
 * chamar `search` e receber os filmes ordenados por similaridade.
 */
export interface SearchEngine {
  /** Filmes já indexados, com seus embeddings. */
  movies: IndexedMovie[];
  /** Busca os filmes mais parecidos com a consulta. */
  search(query: string, topK?: number): Promise<RankedMovie[]>;
}

/** Modelo local do Hugging Face usado para gerar os embeddings. */
export const MODEL = "Xenova/all-MiniLM-L6-v2";

/** Consulta usada pelo CLI e pela interface quando nenhuma é informada. */
export const DEFAULT_QUERY =
  "a thief who enters other people's dreams to steal secrets";

/** Quantidade padrão de resultados retornados pela busca. */
export const DEFAULT_TOP_K = 5;

/** Caminho do catálogo, resolvido a partir da pasta `src/`. */
const MOVIES_PATH = join(import.meta.dirname, "..", "movies.json");

/**
 * Promise do pipeline do Transformers.js.
 *
 * Guardamos a Promise (e não o pipeline pronto) para que chamadas simultâneas
 * compartilhem o mesmo carregamento. O modelo só é baixado na primeira vez e
 * fica em cache no disco.
 */
let embedderPromise: Promise<FeatureExtractionPipeline> | undefined;

/**
 * Retorna o pipeline de extração de features, criando-o na primeira chamada.
 *
 * `dtype: "q8"` carrega a versão quantizada em 8 bits do modelo, que ocupa
 * menos espaço e é mais rápida, com perda pequena de qualidade.
 *
 * @returns Pipeline pronto para transformar textos em embeddings.
 */
function getEmbedder(): Promise<FeatureExtractionPipeline> {
  embedderPromise ??= pipeline("feature-extraction", MODEL, { dtype: "q8" });
  return embedderPromise;
}

/**
 * Verifica se um valor desconhecido tem o formato de um `Movie`.
 *
 * Esse é um **type guard**: além de retornar `boolean`, o TypeScript passa a
 * tratar o valor como `Movie` dentro do bloco em que o teste for verdadeiro.
 * A validação em runtime é importante porque o JSON vem de fora do código.
 *
 * @param value Valor vindo do `JSON.parse`, ainda sem tipo confiável.
 * @returns `true` se o objeto tiver todos os campos esperados.
 */
function isMovie(value: unknown): value is Movie {
  if (typeof value !== "object" || value === null) return false;

  const movie = value as Record<string, unknown>;
  return (
    typeof movie.id === "number" &&
    typeof movie.title === "string" &&
    typeof movie.year === "number" &&
    Array.isArray(movie.genres) &&
    movie.genres.every((genre) => typeof genre === "string") &&
    typeof movie.description === "string"
  );
}

/**
 * Verifica se um valor é uma lista de números.
 *
 * Usamos isso para validar o retorno de `Tensor.tolist()`, que é tipado como
 * `any[]` porque um tensor pode ter qualquer quantidade de dimensões.
 *
 * @param value Valor a ser validado.
 * @returns `true` se for um array em que todos os itens são números.
 */
function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "number")
  );
}

/**
 * Lê e valida o catálogo de filmes.
 *
 * O `readFile` recebe `"utf8"` para devolver uma string em vez de um `Buffer`.
 * Depois do `JSON.parse`, o resultado é `unknown`: só confiamos nos dados
 * após passar pela validação de `isMovie`.
 *
 * @param path Caminho do arquivo JSON (por padrão, `movies.json`).
 * @returns Lista de filmes validada.
 * @throws Se o arquivo não existir, não for JSON ou tiver itens inválidos.
 */
export async function loadMovies(path = MOVIES_PATH): Promise<Movie[]> {
  const raw = await readFile(path, "utf8");
  const data: unknown = JSON.parse(raw);

  if (!Array.isArray(data)) {
    throw new Error(`Esperava um array de filmes em: ${path}`);
  }

  const records: unknown[] = data;
  const movies = records.filter(isMovie);

  if (movies.length !== records.length) {
    throw new Error(`Arquivo de filmes inválido: ${path}`);
  }

  return movies;
}

/**
 * Monta o texto que será transformado no embedding de um filme.
 *
 * Incluímos título, ano, gêneros e sinopse porque o modelo só "enxerga" o
 * texto que recebe. Quanto mais contexto relevante, melhor a busca.
 *
 * @param movie Filme que será indexado.
 * @returns Texto descritivo usado pelo modelo.
 */
function movieToText(movie: Movie): string {
  return [
    `${movie.title} (${movie.year})`,
    `Genres: ${movie.genres.join(", ")}.`,
    movie.description,
  ].join(". ");
}

/**
 * Converte a saída do pipeline em uma lista de vetores.
 *
 * Para um lote de textos, o tensor tem formato `[quantidade, dimensões]`.
 * `tolist()` devolve arrays aninhados; aqui validamos que cada linha é mesmo
 * uma lista de números antes de devolver o resultado tipado.
 *
 * @param tensor Tensor produzido pelo pipeline.
 * @returns Um embedding por texto enviado.
 * @throws Se o tensor estiver vazio ou em um formato inesperado.
 */
function toEmbeddings(tensor: Tensor): Embedding[] {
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
 * Gera embeddings para um ou mais textos.
 *
 * - `pooling: "mean"` combina os vetores de todos os tokens em um único vetor.
 * - `normalize: true` aplica normalização L2, deixando cada vetor com norma 1.
 * - Enviar todos os textos de uma vez é mais eficiente do que chamar o
 *   pipeline um por um.
 *
 * @param texts Textos que serão convertidos em vetores.
 * @returns Lista de embeddings na mesma ordem dos textos.
 */
export async function embedTexts(texts: string[]): Promise<Embedding[]> {
  if (texts.length === 0) return [];

  const embedder = await getEmbedder();
  const output = await embedder(texts, { pooling: "mean", normalize: true });

  return toEmbeddings(output);
}

/**
 * Cria o índice em memória: gera o embedding de cada filme.
 *
 * O resultado é um novo array (`{ ...movie, embedding }`), sem alterar os
 * objetos originais. A ordem dos embeddings é a mesma dos filmes enviados.
 *
 * @param movies Filmes que serão indexados.
 * @returns Filmes com o campo `embedding` preenchido.
 */
export async function indexMovies(movies: Movie[]): Promise<IndexedMovie[]> {
  const embeddings = await embedTexts(movies.map(movieToText));

  if (embeddings.length !== movies.length) {
    throw new Error(
      `Esperava ${movies.length} embeddings, mas recebi ${embeddings.length}.`,
    );
  }

  return movies.map((movie, index) => {
    const embedding = embeddings[index];

    if (!embedding) {
      throw new Error(`Embedding ausente para o filme "${movie.title}".`);
    }

    return { ...movie, embedding };
  });
}

/**
 * Calcula a similaridade de cosseno entre dois vetores.
 *
 * A fórmula é `(A · B) / (||A|| × ||B||)`, ou seja, o cosseno do ângulo entre
 * os vetores. O resultado fica entre `-1` e `1`:
 * - `1` → mesma direção (muito parecidos);
 * - `0` → vetores ortogonais (sem relação);
 * - `-1` → direções opostas.
 *
 * Só faz sentido comparar vetores do mesmo modelo, por isso validamos o
 * tamanho antes de calcular.
 *
 * @param a Primeiro embedding.
 * @param b Segundo embedding.
 * @returns Similaridade de cosseno entre os dois vetores.
 * @throws Se os vetores tiverem dimensões diferentes.
 */
export function cosineSimilarity(a: Embedding, b: Embedding): number {
  if (a.length !== b.length) {
    throw new Error(
      `Embeddings com dimensões diferentes (${a.length} e ${b.length}).`,
    );
  }

  return cos_sim(a, b);
}

/**
 * Busca os filmes mais próximos semanticamente de uma consulta.
 *
 * O fluxo é:
 * 1. transformar a consulta em embedding;
 * 2. comparar com o embedding de cada filme;
 * 3. ordenar do maior score para o menor;
 * 4. cortar os `topK` primeiros.
 *
 * @param query Consulta em linguagem natural.
 * @param movies Filmes já indexados.
 * @param topK Quantidade máxima de resultados.
 * @returns Filmes ordenados por similaridade.
 */
export async function searchMovies(
  query: string,
  movies: IndexedMovie[],
  topK = DEFAULT_TOP_K,
): Promise<RankedMovie[]> {
  if (movies.length === 0) return [];

  const [queryEmbedding] = await embedTexts([query]);

  if (!queryEmbedding) {
    throw new Error("Não foi possível gerar o embedding da consulta.");
  }

  // Garante um limite inteiro entre 1 e a quantidade de filmes disponíveis.
  const limit = Math.min(Math.max(1, Math.trunc(topK)), movies.length);

  return movies
    .map((movie) => ({
      movie,
      score: cosineSimilarity(queryEmbedding, movie.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Cria o motor de busca e indexa o catálogo uma única vez.
 *
 * A indexação é a parte cara: carrega o modelo e gera um vetor para cada
 * filme. O CLI cria o motor uma vez; o servidor faz o mesmo ao iniciar e
 * reaproveita o índice em todas as requisições.
 *
 * @returns Motor pronto para receber consultas.
 */
export async function createSearchEngine(): Promise<SearchEngine> {
  const movies = await indexMovies(await loadMovies());

  return {
    movies,
    search: (query, topK = DEFAULT_TOP_K) => searchMovies(query, movies, topK),
  };
}
