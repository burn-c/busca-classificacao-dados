import { ChromaNotFoundError } from "chromadb";
import type { Collection } from "chromadb";
import {
  createChromaClient,
  readCollectionName,
  readIntEnv,
} from "./src/config.ts";
import { MODEL, embeddingFunction } from "./src/embedder.ts";

/** Consulta usada quando nenhuma é passada pela linha de comando. */
const DEFAULT_QUERY = "A movie about animals";

/** Quantidade padrão de resultados exibidos. */
const DEFAULT_TOP_K = 5;

/**
 * Lê a consulta a partir dos argumentos da linha de comando.
 *
 * `process.argv` contém `[node, caminho-do-script, ...argumentos]`, por isso
 * usamos `slice(2)`. O pnpm pode encaminhar o separador `--`; ele é removido
 * para não virar parte da consulta.
 *
 * Exemplo:
 * `pnpm query -- "a movie about a hacker"` → `"a movie about a hacker"`.
 *
 * @param args Argumentos já sem o executável e o nome do script.
 * @returns A consulta informada ou a consulta padrão.
 */
function readQuery(args: string[]): string {
  return (
    args
      .filter((argument) => argument !== "--")
      .join(" ")
      .trim() || DEFAULT_QUERY
  );
}

/**
 * Corta um texto longo para caber no terminal.
 *
 * @param text Texto original.
 * @param maxLength Tamanho máximo antes do corte.
 * @returns Texto original ou um trecho com reticências.
 */
function excerpt(text: string | undefined, maxLength = 180): string {
  if (!text) return "";

  return text.length <= maxLength
    ? text
    : `${text.slice(0, maxLength).trimEnd()}…`;
}

/**
 * Remove o título que foi concatenado no início do documento.
 *
 * No loader, o documento é salvo como `"<título>. <sinopse>"` para dar mais
 * contexto ao embedding. Na hora de exibir, evitamos repetir o título.
 *
 * @param document Documento vindo do Chroma.
 * @param title Título presente nos metadados.
 * @returns Sinopse sem o prefixo do título.
 */
function stripTitle(
  document: string | null | undefined,
  title: string,
): string {
  if (!document) return "";

  const prefix = `${title}. `;
  return document.startsWith(prefix)
    ? document.slice(prefix.length)
    : document;
}

/**
 * Executa a consulta e imprime os resultados no terminal.
 */
async function main(): Promise<void> {
  const query = readQuery(process.argv.slice(2));
  const collectionName = readCollectionName();
  const topK = readIntEnv("TOP_K", DEFAULT_TOP_K, 1);
  const client = createChromaClient();

  let collection: Collection;

  try {
    collection = await client.getCollection({
      name: collectionName,
      embeddingFunction,
    });
  } catch (error) {
    if (error instanceof ChromaNotFoundError) {
      throw new Error(
        `Coleção "${collectionName}" não encontrada. ` +
          'Rode "pnpm start" para carregar os dados.',
      );
    }

    throw error;
  }

  const total = await collection.count();

  if (total === 0) {
    throw new Error(
      `A coleção "${collectionName}" está vazia. Rode "pnpm start" para carregar os dados.`,
    );
  }

  const results = await collection.query({
    queryTexts: [query],
    nResults: Math.min(topK, total),
    include: ["documents", "metadatas", "distances"],
  });

  const metadatas = results.metadatas?.[0] ?? [];
  const documents = results.documents?.[0] ?? [];
  const distances = results.distances?.[0] ?? [];

  console.log(`Modelo: ${MODEL}`);
  console.log(`Coleção: ${collectionName} (${total} registros)`);
  console.log(`Consulta: "${query}"\n`);

  if (metadatas.length === 0) {
    console.log("Nenhum resultado encontrado.");
    return;
  }

  metadatas.forEach((metadata, index) => {
    const title =
      typeof metadata?.title === "string" ? metadata.title : "(sem título)";
    const tags = typeof metadata?.tags === "string" ? metadata.tags : "";
    const split = typeof metadata?.split === "string" ? metadata.split : "";
    const distance = distances[index];
    const synopsis = excerpt(stripTitle(documents[index], title));

    console.log(
      `${String(index + 1).padStart(2, "0")}. ${title} — distância ${distance?.toFixed(4) ?? "—"}`,
    );

    if (tags) console.log(`    Tags: ${tags}`);
    if (split) console.log(`    Split: ${split}`);
    if (synopsis) console.log(`    Sinopse: ${synopsis}`);

    console.log();
  });
}

try {
  await main();
} catch (error) {
  console.error("\nFalha na consulta:", error);
  process.exitCode = 1;
}
