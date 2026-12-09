import { ChromaClient } from "chromadb";

/** Nome padrão da coleção no ChromaDB. */
export const DEFAULT_COLLECTION = "mpst_movies";

/**
 * Lê o nome da coleção da variável `COLLECTION_NAME`.
 *
 * @returns Nome configurado ou o padrão `mpst_movies`.
 */
export function readCollectionName(): string {
  return (process.env.COLLECTION_NAME ?? "").trim() || DEFAULT_COLLECTION;
}

/**
 * Lê uma variável de ambiente numérica.
 *
 * @param name Nome da variável (ex.: `BATCH_SIZE`).
 * @param fallback Valor usado quando a variável não existe ou é inválida.
 * @param min Valor mínimo aceito.
 * @returns Número inteiro válido.
 */
export function readIntEnv(
  name: string,
  fallback: number,
  min: number,
): number {
  const raw = process.env[name];

  if (raw === undefined || raw.trim() === "") return fallback;

  const value = Number.parseInt(raw, 10);

  if (Number.isNaN(value) || value < min) {
    console.warn(`Valor inválido para ${name}="${raw}"; usando ${fallback}.`);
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
export function createChromaClient(): ChromaClient {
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
