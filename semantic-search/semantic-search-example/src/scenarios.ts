/**
 * Um cenário de teste da busca semântica.
 *
 * A ideia é fixar uma consulta e o filme que esperamos ver em 1º lugar.
 * Se o ranking mudar (por troca de modelo, dados ou algoritmo), o cenário
 * falha e chama atenção para uma possível regressão.
 */
export interface SearchScenario {
  /** Identificador curto e estável, usado pela interface. */
  id: string;
  /** Consulta em linguagem natural enviada ao modelo. */
  query: string;
  /** Título exato do filme esperado em 1º lugar. */
  expected: string;
}

/**
 * Cenários usados pela interface web e pelos testes manuais.
 *
 * As consultas estão em inglês porque o modelo `all-MiniLM-L6-v2` é
 * otimizado para esse idioma. Em um projeto com consultas em português,
 * vale trocar o modelo por uma versão multilíngue.
 */
export const SCENARIOS: SearchScenario[] = [
  {
    id: "inception",
    query: "a thief who enters other people's dreams to steal secrets",
    expected: "Inception",
  },
  {
    id: "matrix",
    query: "a hacker discovers that reality is a simulation",
    expected: "The Matrix",
  },
  {
    id: "interstellar",
    query: "a journey through space to find a new home for humanity",
    expected: "Interstellar",
  },
  {
    id: "godfather",
    query: "a mafia family and a reluctant son",
    expected: "The Godfather",
  },
  {
    id: "toy-story",
    query: "an animated movie about toys that come to life",
    expected: "Toy Story",
  },
  {
    id: "spirited-away",
    query: "a young girl in a world of spirits",
    expected: "Spirited Away",
  },
  {
    id: "mad-max",
    query: "a post-apocalyptic desert chase",
    expected: "Mad Max: Fury Road",
  },
  {
    id: "her",
    query: "a man falls in love with an artificial intelligence",
    expected: "Her",
  },
  {
    id: "parasite",
    query: "a poor family pretends to work for a wealthy household",
    expected: "Parasite",
  },
  {
    id: "silence-of-the-lambs",
    query: "a serial killer hunted by a young FBI trainee",
    expected: "The Silence of the Lambs",
  },
  {
    id: "la-la-land",
    query: "a jazz pianist and an actress chasing their dreams",
    expected: "La La Land",
  },
];
