# Data Loader · ChromaDB

Projeto de estudo da trilha de **Busca semântica e Classificação de Dados** que
usa o [ChromaDB](https://www.trychroma.com/) como **banco de dados vetorial**
para armazenar filmes e servir de base para uma busca semântica.

O objetivo é entender o fluxo de **carregar dados → gerar embeddings →
persistir em uma coleção** antes de construir a camada de busca.

## Estado atual

O script `load-data.ts` já demonstra o básico da API do ChromaDB:

- conecta ao servidor local do Chroma;
- cria (ou obtém) a coleção `movies`;
- insere 3 filmes de exemplo com **embeddings fictícios** de 3 dimensões.

A leitura do dataset real e a geração de embeddings ainda são os próximos passos.

> Os vetores do exemplo não têm significado semântico. Eles existem apenas para
> mostrar o formato de `ids`, `metadatas` e `embeddings` aceito pelo Chroma.

## Stack

- **TypeScript** (executado diretamente pelo Node via type stripping)
- **Node.js 24+**
- **[chromadb](https://github.com/chroma-core/chroma)** (cliente JavaScript)
- **[@chroma-core/default-embed](https://www.npmjs.com/package/@chroma-core/default-embed)** (geração de embeddings, próxima etapa)
- **[csv-parser](https://www.npmjs.com/package/csv-parser)** (leitura do dataset, próxima etapa)
- **ChromaDB server** (local, via Docker ou Python)
- **pnpm**

## Dataset MPST

O projeto usa o dataset **MPST: Movie Plot Synopses with Tags**, com milhares de
filmes e suas sinopses:

- **Arquivo:** `mpst_full_data.csv`
- **Download:** <https://www.kaggle.com/datasets/cryptexcode/mpst-movie-plot-synopses-with-tags>
- **Colunas:** `imdb_id`, `title`, `plot_synopsis`, `tags`, `split`, `synopsis_source`

O CSV tem cerca de **77 MB** e **não é versionado** no Git. Isso evita deixar o
repositório pesado e mantém o dataset reproduzível a partir da fonte pública.
Baixe o arquivo e coloque-o na raiz desta pasta:

```text
data-loader/
├── mpst_full_data.csv
├── load-data.ts
└── ...
```

> O script atual ainda não lê o CSV; ele está preparado para a próxima etapa do
> estudo.

## Pré-requisitos

- **Node.js 24+**
- **pnpm**
- Um **servidor ChromaDB** acessível em `http://localhost:8000`

Subindo o Chroma com Docker:

```bash
docker run --rm -p 8000:8000 chromadb/chroma
```

Ou com Python:

```bash
pip install chromadb
chroma run --path ./chroma_data
```

> A pasta `chroma_data/` é ignorada pelo Git.

## Como rodar

```bash
# 1. Instalar as dependências
pnpm install

# 2. Com o ChromaDB rodando, carregar os dados de exemplo
pnpm start
```

O script conclui sem imprimir nada quando tudo dá certo. Para conferir os
registros na coleção:

```bash
node --input-type=module -e 'import { ChromaClient } from "chromadb"; const client = new ChromaClient(); const collection = await client.getOrCreateCollection({ name: "movies" }); console.log("Registros:", await collection.count());'
```

## Como funciona

1. **`new ChromaClient()`** conecta ao servidor Chroma em `localhost:8000`.
2. **`getOrCreateCollection({ name: "movies" })`** cria a coleção se ela ainda
   não existir. Uma coleção é parecida com uma tabela: agrupa vetores e
   metadados relacionados.
3. **`collection.add(...)`** insere os registros:
   - `ids`: identificadores únicos de cada filme;
   - `metadatas`: dados filtráveis (título, ano, gêneros);
   - `embeddings`: vetores que representam cada filme no espaço vetorial.

Quando os dados reais forem carregados, também faz sentido incluir `documents`
com a sinopse, permitindo que o Chroma devolva o texto original nas consultas.

## Estrutura

```text
.
├── load-data.ts         # Conexão com o Chroma e carga dos filmes de exemplo
├── mpst_full_data.csv   # Dataset local (não versionado)
├── package.json         # Dependências e script de execução
├── pnpm-lock.yaml       # Lockfile do pnpm
├── pnpm-workspace.yaml  # Builds nativos permitidos (onnxruntime-node, protobufjs, sharp)
├── .gitignore
└── README.md
```

## Próximos passos

- [ ] Ler o CSV em stream com `csv-parser`.
- [ ] Gerar embeddings reais com `@chroma-core/default-embed`.
- [ ] Inserir os registros em lotes para não sobrecarregar o servidor.
- [ ] Usar `upsert` em vez de `add` para tornar a carga idempotente.
- [ ] Incluir a sinopse em `documents`.
- [ ] Construir a busca por similaridade e integrar com a interface web.

## Notas de estudo

- **Banco vetorial × banco relacional:** em vez de comparar colunas, o Chroma
  compara vetores. A consulta pergunta "quais vetores estão mais próximos?".
- **Dimensão fixa:** a primeira inserção define a dimensão da coleção. Se trocar
  o modelo de embeddings, use outra coleção ou recrie a atual.
- **IDs únicos:** usar `add` com um ID existente gera conflito; `upsert` resolve
  isso atualizando o registro.
- **Metadados são filtráveis:** ano, gênero ou fonte podem ser usados como
  filtros antes da comparação vetorial.
- **Embeddings fictícios:** os vetores `[0.1, 0.2, 0.3]` etc. servem apenas para
  aprender a API; não representam os filmes.
- **Dataset fora do Git:** dados grandes e públicos devem ser baixados, não
  versionados. Segredos e arquivos `.env` seguem a mesma regra.

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
