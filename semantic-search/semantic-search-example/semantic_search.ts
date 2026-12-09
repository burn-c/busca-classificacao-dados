import {
  createSearchEngine,
  DEFAULT_QUERY,
  MODEL,
} from "./src/search.ts";
import type { RankedMovie } from "./src/search.ts";

/**
 * Lê a consulta a partir dos argumentos da linha de comando.
 *
 * `process.argv` contém `[node, caminho-do-script, ...argumentos]`, por isso
 * usamos `slice(2)`. O pnpm às vezes encaminha o separador `--` junto com os
 * argumentos; ele é removido para não virar parte da consulta.
 *
 * Exemplo:
 * `pnpm start -- "a journey through space"` → `"a journey through space"`.
 *
 * @param args Argumentos já sem o executável e o nome do script.
 * @returns A consulta informada ou a consulta padrão se nada for passado.
 */
function readQueryFromArgs(args: string[]): string {
  return (
    args
      .filter((argument) => argument !== "--")
      .join(" ")
      .trim() || DEFAULT_QUERY
  );
}

/**
 * Imprime o cabeçalho e os resultados da busca no terminal.
 *
 * `entries()` devolve pares `[índice, valor]`, permitindo numerar os
 * resultados. `padStart(2, "0")` transforma `1` em `"01"` para alinhar a
 * listagem.
 *
 * @param query Consulta que foi executada.
 * @param totalMovies Quantidade de filmes no índice.
 * @param results Filmes já ordenados por similaridade.
 */
function printResults(
  query: string,
  totalMovies: number,
  results: RankedMovie[],
): void {
  console.log(`Modelo: ${MODEL}`);
  console.log(`Filmes indexados: ${totalMovies}`);
  console.log(`Consulta: "${query}"\n`);

  for (const [index, { movie, score }] of results.entries()) {
    console.log(
      `${String(index + 1).padStart(2, "0")}. ${movie.title} (${movie.year}) — ${score.toFixed(4)}`,
    );
    console.log(`    ${movie.genres.join(", ")}`);
  }
}

// 1. Descobre a consulta (argumento do CLI ou o valor padrão).
const query = readQueryFromArgs(process.argv.slice(2));

// 2. Carrega o modelo e indexa os filmes uma única vez.
const engine = await createSearchEngine();

// 3. Gera o embedding da consulta e compara com o índice.
const results = await engine.search(query);

// 4. Mostra o resultado formatado no terminal.
printResults(query, engine.movies.length, results);
