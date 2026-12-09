<h1 align="center">
  Busca Semântica e Classificação de Dados
</h1>

<h3 align="center">
  Projetos de estudo sobre embeddings, busca semântica e classificação de dados
</h3>

<h5 align="center">
  Feito com TypeScript | Python | Node.js | pnpm/uv
</h5>

<p align="center">
  <img alt="GitHub language count" src="https://img.shields.io/github/languages/count/burn-c/busca-classificacao-dados?color=10B981">
  <img alt="License" src="https://img.shields.io/badge/licence-ISC-10B981">
  <a href="https://www.linkedin.com/in/carlosoliveiradev/">
    <img alt="Made by Carlos Oliveira" src="https://img.shields.io/badge/made%20by-carlos%20oliveira-10B981">
  </a>
</p>

<p align="center">
  <a href="#-sobre">Sobre</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-projetos">Projetos</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-como-executar">Como executar</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-estrutura-do-repositório">Estrutura</a>&nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="#-tecnologias">Tecnologias</a>
</p>

---

## 💡 Sobre

Este repositório reúne os **projetos de estudo** da trilha de **Busca Semântica e
Classificação de Dados** da pós-graduação **Full-Stack com IA**.

Cada projeto fica em sua própria pasta, com `package.json`, dependências e README
independentes. A ideia é explorar, na prática, como transformar texto e imagens
em vetores (**embeddings**), medir similaridade, buscar por significado e
classificar dados.

## 📚 Projetos

| Projeto | Tema | Stack | Status |
| --- | --- | --- | --- |
| [`semantic-search/embeddings-google-example`](./semantic-search/embeddings-google-example) | Embeddings de texto e imagem com modelos locais e Google Gemini | TypeScript, Transformers.js, Gemini | ✅ concluído |
| [`semantic-search/semantic-search-example`](./semantic-search/semantic-search-example) | Busca semântica sobre filmes usando embeddings locais | TypeScript, Transformers.js | ✅ concluído |
| [`semantic-search/data-loader`](./semantic-search/data-loader) | Carregamento e consulta de filmes no ChromaDB | TypeScript, ChromaDB | 🚧 em andamento |
| [`semantic-search/vector-database`](./semantic-search/vector-database) | Estudos de ChromaDB com o SDK Python | Python, uv, ChromaDB | 🚧 em início |

> Novos experimentos da trilha serão adicionados aqui conforme o curso avança.

## 🚀 Como executar

Cada projeto é independente: entre na pasta correspondente e siga o README local.

```bash
# Exemplo: comparação de embeddings locais e do Google
cd semantic-search/embeddings-google-example
pnpm install
pnpm start
```

> Os comandos, variáveis de ambiente e pré-requisitos variam de um projeto para
> outro — consulte o README de cada pasta.

## 📁 Estrutura do repositório

```text
busca-classificacao-dados/
└── semantic-search/
    ├── embeddings-google-example/   # Embeddings com Transformers.js e Gemini
    │   ├── embeddings.ts
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── README.md
    ├── semantic-search-example/     # Busca semântica sobre filmes
    │   ├── semantic_search.ts
    │   ├── movies.json
    │   ├── package.json
    │   ├── tsconfig.json
    │   └── README.md
    ├── data-loader/                 # Carga e consulta de filmes no ChromaDB
    │   ├── load-data.ts
    │   ├── test-db.ts
    │   ├── package.json
    │   └── README.md
    └── vector-database/             # Estudos de ChromaDB com Python
        ├── pyproject.toml
        ├── uv.lock
        ├── src/vector_database/
        └── README.md
```

## 🛠 Tecnologias

- [TypeScript](https://www.typescriptlang.org/)
- [Python](https://www.python.org/)
- [Node.js](https://nodejs.org/) (execução de `.ts` via type stripping)
- [uv](https://docs.astral.sh/uv/) (ambiente e dependências Python)
- [Hugging Face Transformers.js](https://huggingface.co/docs/transformers.js)
- [Google Gemini](https://ai.google.dev/)
- [ChromaDB](https://www.trychroma.com/) (banco de dados vetorial)
- [pnpm](https://pnpm.io/)

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
