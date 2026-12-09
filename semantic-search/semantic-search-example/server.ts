import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createSearchEngine,
  DEFAULT_QUERY,
  DEFAULT_TOP_K,
  MODEL,
} from "./src/search.ts";
import type { IndexedMovie, Movie, SearchEngine } from "./src/search.ts";
import { SCENARIOS } from "./src/scenarios.ts";

/**
 * Porta do servidor. Pode ser trocada com `PORT=4000 pnpm serve`.
 * O `|| 3000` cobre o caso em que a variável não é um número válido.
 */
const PORT = Number.parseInt(process.env.PORT ?? "3000", 10) || 3000;

/** Pasta de onde os arquivos da interface web são lidos. */
const PUBLIC_DIR = join(import.meta.dirname, "public");

/** Limite máximo aceito na query string `?limit=`, para evitar abusos. */
const MAX_TOP_K = 20;

interface StaticAsset {
  file: string;
  contentType: string;
}

/**
 * Lista branca de arquivos estáticos servidos pelo servidor.
 *
 * Mapear caminhos conhecidos (em vez de concatenar o `pathname` na pasta) é
 * uma proteção simples contra **path traversal**, como `../../etc/passwd`.
 */
const STATIC_ASSETS = new Map<string, StaticAsset>([
  ["/", { file: "index.html", contentType: "text/html; charset=utf-8" }],
  ["/index.html", { file: "index.html", contentType: "text/html; charset=utf-8" }],
  ["/styles.css", { file: "styles.css", contentType: "text/css; charset=utf-8" }],
  ["/app.js", { file: "app.js", contentType: "text/javascript; charset=utf-8" }],
]);

/**
 * Envia uma resposta JSON padronizada.
 *
 * `body` é `unknown` porque cada rota devolve um formato diferente; a
 * serialização com `JSON.stringify` aceita qualquer valor serializável.
 *
 * @param res Resposta HTTP do Node.
 * @param status Código HTTP (200, 400, 404, 500 etc.).
 * @param body Objeto que será convertido em JSON.
 */
function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
): void {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

/**
 * Remove o embedding antes de enviar o filme para a interface.
 *
 * O vetor tem 384 números e não é útil no navegador; enviar só os dados
 * básicos deixa a resposta da API bem menor.
 *
 * @param movie Filme indexado.
 * @returns Objeto público, sem o campo `embedding`.
 */
function toPublicMovie(movie: IndexedMovie): Movie {
  return {
    id: movie.id,
    title: movie.title,
    year: movie.year,
    genres: movie.genres,
    description: movie.description,
  };
}

/**
 * Lê e valida o parâmetro `limit` da query string.
 *
 * Qualquer valor inválido cai no padrão. Valores válidos são limitados ao
 * intervalo de 1 a 20 para manter a resposta pequena.
 *
 * @param rawLimit Valor bruto de `?limit=`, ou `null` se ausente.
 * @returns Quantidade de resultados a retornar.
 */
function parseLimit(rawLimit: string | null): number {
  const parsed = Number.parseInt(rawLimit ?? "", 10);

  if (Number.isNaN(parsed)) return DEFAULT_TOP_K;

  return Math.min(Math.max(parsed, 1), MAX_TOP_K);
}

/**
 * Trata uma requisição HTTP.
 *
 * Rotas disponíveis:
 * - `GET /` → página da interface web;
 * - `GET /styles.css` e `GET /app.js` → assets da página;
 * - `GET /api/info` → modelo, catálogo e cenários;
 * - `GET /api/search?q=...&limit=...` → resultados da busca.
 *
 * @param req Requisição recebida.
 * @param res Resposta que será enviada.
 * @param engine Motor de busca já indexado.
 */
async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  engine: SearchEngine,
): Promise<void> {
  try {
    // `req.url` é relativo; o segundo argumento só fornece a base para o parse.
    const url = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? "localhost"}`,
    );

    if (req.method === "GET") {
      const asset = STATIC_ASSETS.get(url.pathname);

      if (asset) {
        // Lemos o arquivo a cada requisição para que edições no HTML/CSS/JS
        // apareçam ao recarregar a página, sem reiniciar o servidor.
        const body = await readFile(join(PUBLIC_DIR, asset.file));

        res.writeHead(200, {
          "content-type": asset.contentType,
          "cache-control": "no-store",
        });
        res.end(body);
        return;
      }
    }

    if (req.method === "GET" && url.pathname === "/api/info") {
      sendJson(res, 200, {
        model: MODEL,
        movieCount: engine.movies.length,
        defaultQuery: DEFAULT_QUERY,
        defaultTopK: DEFAULT_TOP_K,
        scenarios: SCENARIOS,
        movies: engine.movies.map(toPublicMovie),
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/search") {
      const query = (url.searchParams.get("q") ?? "").trim();

      if (!query) {
        sendJson(res, 400, { error: "Informe uma consulta (parâmetro q)." });
        return;
      }

      const limit = parseLimit(url.searchParams.get("limit"));
      const startedAt = performance.now();
      const results = await engine.search(query, limit);
      const tookMs = Number((performance.now() - startedAt).toFixed(1));

      sendJson(res, 200, {
        query,
        limit,
        tookMs,
        results: results.map(({ movie, score }) => ({
          score,
          movie: toPublicMovie(movie),
        })),
      });
      return;
    }

    // O navegador pede o favicon automaticamente; 204 evita um 404 no console.
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }

    sendJson(res, 404, { error: "Rota não encontrada." });
  } catch (error) {
    console.error("Erro ao processar a requisição:", error);

    if (res.headersSent) {
      res.end();
    } else {
      sendJson(res, 500, { error: "Erro interno no servidor." });
    }
  }
}

// Top-level await é permitido porque o projeto é ESM (`"type": "module"`).
console.log(`Indexando "${MODEL}"...`);
const engine = await createSearchEngine();

const server = createServer((req, res) => {
  // `handleRequest` já trata os próprios erros; o `void` só deixa explícito
  // que não estamos aguardando a Promise no callback do servidor.
  void handleRequest(req, res, engine);
});

/**
 * Trata erros de inicialização, como a porta já estar em uso.
 *
 * `process.exitCode = 1` marca a saída como falha sem derrubar o processo
 * abruptamente, permitindo que o Node finalize com segurança.
 */
server.on("error", (error) => {
  console.error(`Não foi possível iniciar o servidor na porta ${PORT}:`, error);
  process.exitCode = 1;
});

server.listen(PORT, () => {
  console.log(`${engine.movies.length} filmes indexados.`);
  console.log(`Interface: http://localhost:${PORT}`);
});
