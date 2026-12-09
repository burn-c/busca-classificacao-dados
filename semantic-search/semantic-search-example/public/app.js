// @ts-check

/*
 * Interface de teste da busca semântica.
 *
 * O arquivo é JavaScript puro, mas começa com `// @ts-check` para que o
 * TypeScript valide os tipos descritos nos comentários JSDoc. Rode
 * `pnpm typecheck` para conferir.
 */

/**
 * Dados de um filme recebidos da API.
 * @typedef {object} Movie
 * @property {number} id
 * @property {string} title
 * @property {number} year
 * @property {string[]} genres
 * @property {string} description
 */

/**
 * Um resultado da busca: filme + similaridade com a consulta.
 * @typedef {object} SearchResult
 * @property {number} score
 * @property {Movie} movie
 */

/**
 * Resposta de `GET /api/search`.
 * @typedef {object} SearchResponse
 * @property {string} query
 * @property {number} limit
 * @property {number} tookMs
 * @property {SearchResult[]} results
 */

/**
 * Cenário de teste com o filme esperado em 1º lugar.
 * @typedef {object} Scenario
 * @property {string} id
 * @property {string} query
 * @property {string} expected
 */

/**
 * Resposta de `GET /api/info`.
 * @typedef {object} InfoResponse
 * @property {string} model
 * @property {number} movieCount
 * @property {string} defaultQuery
 * @property {number} defaultTopK
 * @property {Scenario[]} scenarios
 * @property {Movie[]} movies
 */

/**
 * Elementos de uma linha da tabela de cenários.
 * @typedef {object} ScenarioRow
 * @property {HTMLTableRowElement} row
 * @property {HTMLTableCellElement} topCell
 * @property {HTMLTableCellElement} scoreCell
 * @property {HTMLTableCellElement} statusCell
 */

/**
 * Busca um elemento e garante que ele existe e é do tipo esperado.
 *
 * `document.querySelector` devolve `Element | null`. Em vez de espalhar
 * casts pelo código, validamos uma vez com `instanceof` e devolvemos o tipo
 * específico (`HTMLInputElement`, `HTMLSelectElement` etc.).
 *
 * @template {Element} T
 * @param {string} selector Seletor CSS do elemento.
 * @param {new () => T} type Construtor DOM esperado.
 * @returns {T} Elemento já validado.
 */
function query(selector, type) {
  const node = document.querySelector(selector);

  if (!(node instanceof type)) {
    throw new Error(`Elemento não encontrado ou com tipo inesperado: ${selector}`);
  }

  return /** @type {T} */ (node);
}

// Referências aos elementos do HTML, todas validadas na inicialização.
const els = {
  meta: query("#meta", HTMLDivElement),
  form: query("#search-form", HTMLFormElement),
  query: query("#query", HTMLInputElement),
  limit: query("#limit", HTMLSelectElement),
  button: query("#search-button", HTMLButtonElement),
  chips: query("#chips", HTMLDivElement),
  status: query("#status", HTMLParagraphElement),
  latency: query("#latency", HTMLSpanElement),
  results: query("#results", HTMLOListElement),
  resultsTitle: query("#results-title", HTMLHeadingElement),
  scenarios: query("#scenarios", HTMLTableSectionElement),
  runScenarios: query("#run-scenarios", HTMLButtonElement),
  scenarioSummary: query("#scenario-summary", HTMLSpanElement),
  catalog: query("#catalog", HTMLDivElement),
  catalogCount: query("#catalog-count", HTMLSpanElement),
};

/**
 * Estado da aplicação.
 *
 * `requestId` evita que uma resposta antiga sobrescreva uma busca mais nova:
 * cada busca incrementa o contador e só renderiza se ainda for a atual.
 *
 * @type {{
 *   info: InfoResponse | null,
 *   requestId: number,
 *   scenarioRunning: boolean,
 *   scenarioRows: Map<string, ScenarioRow>
 * }}
 */
const state = {
  info: null,
  requestId: 0,
  scenarioRunning: false,
  scenarioRows: new Map(),
};

/** Respeita a preferência do sistema por menos animações. */
const reduceMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

/**
 * Cria um elemento HTML com classe e texto opcionais.
 *
 * O template `K` faz o TypeScript inferir o tipo correto a partir da tag:
 * `el("li")` devolve `HTMLLIElement`, `el("td")` devolve
 * `HTMLTableCellElement`, e assim por diante.
 *
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag Nome da tag HTML.
 * @param {string} [className] Classe CSS.
 * @param {string} [text] Texto interno (inserido com `textContent`).
 * @returns {HTMLElementTagNameMap[K]}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);

  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;

  return node;
}

/**
 * Extrai uma mensagem legível de um erro desconhecido.
 *
 * @param {unknown} error Valor capturado em um `catch`.
 * @returns {string}
 */
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Atualiza a linha de status da seção de resultados.
 *
 * @param {string} message Texto exibido.
 * @param {"" | "error"} [tone] Tom visual (erro ou neutro).
 */
function setStatus(message, tone = "") {
  els.status.textContent = message;

  if (tone) {
    els.status.dataset.tone = tone;
  } else {
    delete els.status.dataset.tone;
  }
}

/**
 * Liga/desliga o estado de carregamento da busca.
 *
 * @param {boolean} busy
 */
function setBusy(busy) {
  els.button.disabled = busy;
  els.button.textContent = busy ? "Buscando…" : "Buscar";
  els.results.setAttribute("aria-busy", String(busy));
}

/**
 * Faz uma requisição e devolve o JSON da resposta.
 *
 * O retorno é `any` porque cada endpoint tem um formato diferente; os
 * chamadores fazem o cast para o typedef correspondente.
 *
 * @param {string} url
 * @returns {Promise<any>}
 */
async function fetchJson(url) {
  const response = await fetch(url);
  const isJson = (response.headers.get("content-type") ?? "").includes(
    "application/json",
  );
  const data = isJson ? await response.json() : {};

  if (!response.ok) {
    throw new Error(data.error ?? `HTTP ${response.status}`);
  }

  return data;
}

/**
 * Atualiza a URL com a consulta atual, sem recarregar a página.
 *
 * Assim a busca pode ser compartilhada e o botão "voltar" mantém o estado.
 *
 * @param {string} query
 */
function updateUrl(query) {
  const url = new URL(location.href);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", els.limit.value);
  history.replaceState(null, "", url);
}

/**
 * Renderiza a lista de resultados.
 *
 * A barra visual usa o score de cosseno diretamente, limitado a `0..1`.
 * Ela serve para comparação relativa; não é uma porcentagem de certeza.
 *
 * @param {SearchResponse} data
 */
function renderResults(data) {
  els.results.replaceChildren();
  els.latency.textContent = `${data.tookMs} ms`;

  const count = data.results.length;
  setStatus(
    `${count} ${count === 1 ? "resultado" : "resultados"} para “${data.query}”`,
  );

  data.results.forEach(({ movie, score }, index) => {
    const item = el("li", "result");
    const rank = el("span", "rank", String(index + 1).padStart(2, "0"));
    const body = el("div", "result-body");

    const title = el("h3");
    title.append(
      document.createTextNode(movie.title),
      el("span", "year", ` (${movie.year})`),
    );

    const genres = el("div", "genres");
    for (const genre of movie.genres) {
      genres.append(el("span", "genre", genre));
    }

    body.append(title, genres, el("p", "description", movie.description));

    const scoreWrap = el("div", "score");
    scoreWrap.append(el("span", "score-label", "cosine"));
    scoreWrap.append(el("strong", "", score.toFixed(4)));

    const bar = el("div", "bar");
    bar.setAttribute("role", "img");
    bar.setAttribute(
      "aria-label",
      `Similaridade de cosseno: ${score.toFixed(4)}`,
    );

    const fill = el("span");
    fill.style.width = `${Math.max(0, Math.min(1, score)) * 100}%`;
    bar.append(fill);
    scoreWrap.append(bar);

    item.append(rank, body, scoreWrap);
    els.results.append(item);
  });
}

/**
 * Executa uma busca e atualiza a interface.
 *
 * @param {string} query Consulta em linguagem natural.
 * @returns {Promise<void>}
 */
async function search(query) {
  const text = query.trim();

  if (!text) {
    setStatus("Digite uma consulta para buscar.", "error");
    els.query.focus();
    return;
  }

  const requestId = ++state.requestId;
  const limit = Number(els.limit.value) || 5;

  setBusy(true);
  setStatus("Buscando…");
  els.latency.textContent = "";
  updateUrl(text);

  try {
    const data = /** @type {SearchResponse} */ (
      await fetchJson(
        `/api/search?q=${encodeURIComponent(text)}&limit=${limit}`,
      )
    );

    // Se outra busca começou enquanto esta estava em andamento, ignora.
    if (requestId !== state.requestId) return;

    renderResults(data);
  } catch (error) {
    if (requestId !== state.requestId) return;

    els.results.replaceChildren();
    els.latency.textContent = "";
    setStatus(`Erro na busca: ${errorMessage(error)}`, "error");
  } finally {
    if (requestId === state.requestId) setBusy(false);
  }
}

/**
 * Cria os chips de sugestão a partir dos cenários.
 *
 * Mostramos apenas os primeiros para não poluir o formulário; a tabela
 * abaixo lista todos.
 *
 * @param {Scenario[]} scenarios
 */
function renderChips(scenarios) {
  els.chips.replaceChildren();

  for (const scenario of scenarios.slice(0, 6)) {
    const chip = el("button", "chip", scenario.query);
    chip.type = "button";
    chip.title = `Esperado: ${scenario.expected}`;
    chip.addEventListener("click", () => {
      els.query.value = scenario.query;
      void search(scenario.query);
      els.query.focus();
    });
    els.chips.append(chip);
  }
}

/**
 * Monta a tabela de cenários (ainda sem executá-los).
 *
 * @param {Scenario[]} scenarios
 */
function renderScenarios(scenarios) {
  els.scenarios.replaceChildren();
  state.scenarioRows.clear();

  scenarios.forEach((scenario, index) => {
    const row = document.createElement("tr");
    row.append(el("td", "mono muted", String(index + 1).padStart(2, "0")));

    const queryCell = el("td", "scenario-query");
    const queryButton = el("button", "", scenario.query);
    queryButton.type = "button";
    queryButton.addEventListener("click", () => {
      els.query.value = scenario.query;
      void search(scenario.query);
      els.resultsTitle.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    });
    queryCell.append(queryButton);

    const expectedCell = el("td", "", scenario.expected);
    const topCell = el("td", "muted", "—");
    const scoreCell = el("td", "mono muted", "—");
    const statusCell = el("td", "muted", "—");

    row.append(queryCell, expectedCell, topCell, scoreCell, statusCell);
    els.scenarios.append(row);

    state.scenarioRows.set(scenario.id, {
      row,
      topCell,
      scoreCell,
      statusCell,
    });
  });
}

/**
 * Roda todos os cenários e compara o 1º resultado com o esperado.
 *
 * Funciona como um teste de regressão visual: se o modelo, o catálogo ou o
 * algoritmo mudarem, os cenários que deixarem de acertar ficam vermelhos.
 *
 * @returns {Promise<void>}
 */
async function runScenarios() {
  if (!state.info || state.scenarioRunning) return;

  // Guardamos a referência para o TypeScript manter o narrowing de `info`
  // dentro do loop, mesmo depois dos `await`.
  const info = state.info;

  state.scenarioRunning = true;
  els.runScenarios.disabled = true;
  els.runScenarios.textContent = "Rodando…";

  const total = info.scenarios.length;
  let passed = 0;

  els.scenarioSummary.textContent = `0/${total}`;
  els.scenarioSummary.className = "mono muted";

  for (const scenario of info.scenarios) {
    const refs = state.scenarioRows.get(scenario.id);
    if (!refs) continue;

    refs.topCell.textContent = "…";
    refs.topCell.className = "muted";
    refs.scoreCell.textContent = "…";
    refs.scoreCell.className = "mono muted";
    refs.statusCell.textContent = "buscando";
    refs.statusCell.className = "pending";
    refs.row.classList.remove("row-pass", "row-fail");

    try {
      const data = /** @type {SearchResponse} */ (
        await fetchJson(
          `/api/search?q=${encodeURIComponent(scenario.query)}&limit=1`,
        )
      );

      const top = data.results[0];
      const title = top?.movie.title ?? "—";
      const score = top?.score;
      const ok = title === scenario.expected;

      refs.topCell.textContent = title;
      refs.topCell.className = ok ? "" : "fail";
      refs.scoreCell.textContent =
        typeof score === "number" ? score.toFixed(4) : "—";
      refs.statusCell.textContent = ok ? "✓ passou" : "✗ falhou";
      refs.statusCell.className = ok ? "pass" : "fail";
      refs.row.classList.toggle("row-pass", ok);
      refs.row.classList.toggle("row-fail", !ok);

      if (ok) passed++;
    } catch {
      refs.topCell.textContent = "—";
      refs.topCell.className = "muted";
      refs.scoreCell.textContent = "—";
      refs.statusCell.textContent = "erro";
      refs.statusCell.className = "fail";
      refs.row.classList.add("row-fail");
    }

    els.scenarioSummary.textContent = `${passed}/${total}`;
  }

  els.scenarioSummary.textContent = `${passed}/${total} passaram`;
  els.scenarioSummary.className =
    passed === total ? "pass mono" : "fail mono";
  els.runScenarios.disabled = false;
  els.runScenarios.textContent = "Rodar todos";
  state.scenarioRunning = false;
}

/**
 * Renderiza o catálogo completo de filmes.
 *
 * @param {Movie[]} movies
 */
function renderCatalog(movies) {
  els.catalog.replaceChildren();

  for (const movie of movies) {
    const card = el("article", "catalog-card");
    const title = el("h3");
    title.append(
      document.createTextNode(movie.title),
      el("span", "year", ` (${movie.year})`),
    );

    const genres = el("div", "genres");
    for (const genre of movie.genres) {
      genres.append(el("span", "genre", genre));
    }

    card.append(title, genres, el("p", "description", movie.description));
    els.catalog.append(card);
  }
}

/**
 * Carrega as informações iniciais e executa a primeira busca.
 *
 * A consulta inicial vem de `?q=` quando existe; caso contrário, usamos a
 * consulta padrão definida no backend.
 *
 * @returns {Promise<void>}
 */
async function loadInfo() {
  try {
    const info = /** @type {InfoResponse} */ (
      await fetchJson("/api/info")
    );
    state.info = info;

    els.meta.textContent = `${info.movieCount} filmes indexados · ${info.model}`;
    els.catalogCount.textContent = `(${info.movieCount})`;
    els.query.placeholder = `ex.: ${info.defaultQuery}`;
    els.limit.value = String(info.defaultTopK);

    renderChips(info.scenarios);
    renderScenarios(info.scenarios);
    renderCatalog(info.movies);

    const params = new URLSearchParams(location.search);
    const initialQuery = params.get("q")?.trim() || info.defaultQuery;
    const initialLimit = Number.parseInt(params.get("limit") ?? "", 10);

    if (!Number.isNaN(initialLimit) && initialLimit >= 1 && initialLimit <= 20) {
      els.limit.value = String(initialLimit);
    }

    els.query.value = initialQuery;
    await search(initialQuery);
  } catch (error) {
    els.meta.textContent = "Falha ao carregar o índice.";
    els.scenarios.replaceChildren();

    const row = document.createElement("tr");
    const cell = el(
      "td",
      "fail",
      `Não foi possível carregar os cenários: ${errorMessage(error)}`,
    );
    cell.colSpan = 6;
    row.append(cell);
    els.scenarios.append(row);

    setStatus(
      `Não foi possível carregar a API: ${errorMessage(error)}`,
      "error",
    );
  }
}

// Formulário: o `submit` cobre o clique no botão e a tecla Enter.
els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  void search(els.query.value);
});

// Trocar o Top N repete a busca atual, se houver uma consulta.
els.limit.addEventListener("change", () => {
  if (els.query.value.trim()) void search(els.query.value);
});

els.runScenarios.addEventListener("click", () => {
  void runScenarios();
});

// Atalho "/" para focar a busca, exceto quando o usuário está digitando.
document.addEventListener("keydown", (event) => {
  const target = event.target;
  const isTyping =
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement;

  if (event.key === "/" && !isTyping) {
    event.preventDefault();
    els.query.focus();
  }
});

void loadInfo();
