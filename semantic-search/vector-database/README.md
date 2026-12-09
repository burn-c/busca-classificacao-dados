# Vector Database · ChromaDB (Python)

Projeto de estudo da trilha de **Busca semântica e Classificação de Dados** que
explora o [ChromaDB](https://www.trychroma.com/) pelo **SDK Python**, como
complemento ao [`data-loader`](../data-loader), que faz a carga usando Node.js.

O objetivo é comparar as duas abordagens e entender o ChromaDB também pelo
ecossistema Python, usando [`uv`](https://docs.astral.sh/uv/) para gerenciar o
ambiente e as dependências.

## Estado atual

Este projeto ainda é um **scaffold inicial** criado com `uv init`:

- `pyproject.toml` declara a dependência `chromadb`;
- `uv.lock` fixa as versões;
- `src/vector_database/__init__.py` expõe `main()`, que apenas imprime
  `Hello from vector-database!`.

A conexão com o Chroma, a criação de coleções e as consultas são os próximos
passos.

## Stack

- **Python 3.13**
- **uv** (gerenciador de ambiente e dependências)
- **[ChromaDB](https://www.trychroma.com/)** (SDK Python)

## Pré-requisitos

- **Python 3.13+**
- **uv**

## Como rodar

```bash
# 1. Criar/atualizar o ambiente virtual e instalar as dependências
uv sync

# 2. Executar o entrypoint do projeto
uv run vector-database
```

Saída esperada:

```text
Hello from vector-database!
```

> O `uv sync` cria a pasta `.venv/`, que **não é versionada**.

## Estrutura

```text
vector-database/
├── .python-version          # Versão do Python usada pelo uv
├── pyproject.toml           # Metadados e dependências
├── uv.lock                  # Lockfile do uv
├── src/
│   └── vector_database/
│       └── __init__.py      # Entrypoint atual
├── .gitignore
└── README.md
```

> A pasta `chroma/`, usada para persistência local quando o servidor do Chroma
> roda apontando para este diretório, também fica fora do Git.

## Próximos passos

- [ ] Conectar ao servidor ChromaDB local.
- [ ] Criar uma coleção de filmes.
- [ ] Inserir documentos e metadados pelo SDK Python.
- [ ] Gerar embeddings e fazer consultas por similaridade.
- [ ] Comparar os resultados com a implementação em Node.js do `data-loader`.

## Notas de estudo

- **Dois SDKs, o mesmo banco:** o Chroma expõe uma API HTTP; o `data-loader` usa
  o cliente JavaScript e este projeto usa o cliente Python.
- **`uv` no lugar de `pip` + `venv`:** o `uv sync` resolve, baixa e instala as
  dependências a partir do `uv.lock`.
- **Ambiente isolado:** o `.venv/` é descartável e não deve ser versionado.
- **Persistência local:** dados do Chroma em `chroma/` são estado local, não
  código-fonte.

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
