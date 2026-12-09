# Data Loader · ChromaDB

Projeto de estudo da trilha de **Busca semântica e Classificação de Dados** que
usa o [ChromaDB](https://www.trychroma.com/) como **banco de dados vetorial**
para armazenar filmes e servir de base para uma busca semântica.

O objetivo é entender o fluxo completo de **carregar dados → gerar embeddings →
persistir em uma coleção** antes de construir a camada de busca.

## Estado atual

O `load-data.ts` já faz a carga real do dataset:

- lê o CSV em **stream** com `csv-parser`;
- normaliza título, sinopse, tags, split e fonte;
- gera embeddings locais de **384 dimensões** com o `all-MiniLM-L6-v2`;
- envia os filmes ao ChromaDB em **lotes**;
- usa `upsert`, então a carga é **idempotente** (rodar de novo não duplica);
- valida a dimensão da coleção antes de inserir;
- mostra o progresso e o total de registros ao final;
- permite consultar a coleção pelo terminal com `pnpm query`.

## Stack

- **TypeScript** (executado diretamente pelo Node via type stripping)
- **Node.js 24+**
- **[chromadb](https://github.com/chroma-core/chroma)** (cliente JavaScript)
- **[@huggingface/transformers](https://huggingface.co/docs/transformers.js)** (embeddings locais)
- **[csv-parser](https://www.npmjs.com/package/csv-parser)** (leitura do CSV em stream)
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

# 2. Com o ChromaDB rodando, carregar os dados
pnpm start
```

Por padrão, o script carrega **500 filmes** na coleção `mpst_movies`, em lotes
de 100. Na primeira execução, o modelo é baixado para o cache local (algumas
dezenas de MB).

### Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `MAX_MOVIES` | `500` | Quantidade máxima de filmes. Use `0` para carregar o CSV inteiro. |
| `BATCH_SIZE` | `100` | Quantidade de filmes por lote enviado ao Chroma. |
| `COLLECTION_NAME` | `mpst_movies` | Nome da coleção no ChromaDB. |
| `CHROMA_URL` | `http://localhost:8000` | Endereço do servidor Chroma. |
| `TOP_K` | `5` | Quantidade de resultados exibidos por `pnpm query`. |

Exemplos:

```bash
# Carga rápida para testar
MAX_MOVIES=100 BATCH_SIZE=50 pnpm start

# Carregar o dataset inteiro (pode demorar)
MAX_MOVIES=0 pnpm start

# Usar outra coleção
COLLECTION_NAME=mpst_test MAX_MOVIES=50 pnpm start
```

> A coleção padrão é `mpst_movies` para não conflitar com a antiga coleção de
> exemplo `movies`, que usava vetores fictícios de 3 dimensões.

## Scripts

| Comando | Descrição |
| --- | --- |
| `pnpm start` | Lê o CSV, gera embeddings e carrega o ChromaDB |
| `pnpm query` | Consulta a coleção por similaridade |
| `pnpm typecheck` | Verifica os tipos com `tsc --noEmit` |

## Como conferir a carga

```bash
node --input-type=module -e 'import { ChromaClient } from "chromadb"; const client = new ChromaClient(); const collection = await client.getCollection({ name: "mpst_movies" }); console.log("Registros:", await collection.count());'
```

## Consultar o banco

O script `test-db.ts` faz uma busca por similaridade usando o mesmo modelo do
loader:

```bash
# Consulta padrão: "A movie about animals"
pnpm query

# Consulta personalizada
pnpm query -- "a mafia family and a reluctant son"

# Mais resultados
TOP_K=10 pnpm query -- "a movie about animals"
```

Ele imprime título, distância, tags, split e um trecho da sinopse. A consulta
usa `collection.query({ queryTexts })`, então a mesma `embeddingFunction` do
loader é passada ao obter a coleção.

> Distância menor significa resultado mais próximo. O valor absoluto depende da
> métrica configurada no Chroma; compare resultados da mesma consulta.

Exemplo de saída:

```text
Modelo: Xenova/all-MiniLM-L6-v2
Coleção: mpst_movies (500 registros)
Consulta: "a mafia family and a reluctant son"

01. Little Caesar — distância 1.2865
    Tags: violence
    Split: train
    Sinopse: Small-time Italian-American criminals Caesar Enrico "Rico" Bandello…
```

## Como funciona

1. **Lê o CSV em stream** com `createReadStream(...).pipe(csv())`. O arquivo
   inteiro não precisa caber na memória.
2. **Normaliza cada linha**: ignora registros sem título ou sinopse, usa o
   `imdb_id` como ID e junta título + sinopse em `documents`.
3. **Gera embeddings em lote** com o `all-MiniLM-L6-v2`, usando
   `pooling: "mean"` e normalização L2.
4. **Envia para o Chroma** com `collection.upsert({ ids, documents, metadatas,
   embeddings })`.
5. **Valida a dimensão da coleção** antes da carga: se ela já existir com
   vetores de outra dimensão, o script avisa e não tenta inserir.
6. **Repete até o limite** definido em `MAX_MOVIES` ou até o fim do dataset.

### Metadados gravados

| Campo | Origem |
| --- | --- |
| `title` | Coluna `title` |
| `imdbId` | Coluna `imdb_id` |
| `tags` | Coluna `tags`, normalizada como string separada por vírgulas |
| `split` | Coluna `split` |
| `synopsisSource` | Coluna `synopsis_source` |

## Estrutura

```text
.
├── load-data.ts         # Leitura do CSV, embeddings e carga no Chroma
├── test-db.ts           # Consulta por similaridade no terminal
├── src/
│   ├── config.ts        # Cliente Chroma e variáveis de ambiente
│   └── embedder.ts      # Pipeline de embeddings compartilhado
├── mpst_full_data.csv   # Dataset local (não versionado)
├── package.json         # Dependências e scripts
├── pnpm-lock.yaml       # Lockfile do pnpm
├── pnpm-workspace.yaml  # Builds nativos permitidos (onnxruntime-node, protobufjs, sharp)
├── tsconfig.json        # TypeScript estrito (ESM + type stripping)
├── .gitignore
└── README.md
```

## Próximos passos

- [x] Ler o CSV em stream com `csv-parser`.
- [x] Gerar embeddings reais com `@huggingface/transformers`.
- [x] Inserir os registros em lotes.
- [x] Usar `upsert` para tornar a carga idempotente.
- [x] Incluir a sinopse em `documents`.
- [x] Consultar a coleção por similaridade pelo terminal (`pnpm query`).
- [ ] Integrar a busca com a interface web.
- [ ] Experimentar filtros por metadados (`split`, `tags`).
- [ ] Avaliar a qualidade dos resultados com um conjunto de consultas.

## Notas de estudo

- **Banco vetorial × banco relacional:** em vez de comparar colunas, o Chroma
  compara vetores. A consulta pergunta "quais vetores estão mais próximos?".
- **Dimensão fixa:** a primeira inserção define a dimensão da coleção. O MiniLM
  gera 384 dimensões; se trocar o modelo, use outra coleção ou recrie a atual.
- **IDs únicos:** usar `add` com um ID existente gera conflito; `upsert` resolve
  isso atualizando o registro.
- **Metadados são filtráveis:** `split`, `tags` e `synopsisSource` podem ser
  usados em filtros antes da comparação vetorial.
- **Mesma função de embedding:** o loader e a consulta precisam usar o mesmo
  modelo. Se trocar o modelo, recrie a coleção para manter as dimensões e o
  espaço vetorial consistentes.
- **Distância × similaridade:** o Chroma devolve uma distância (menor = mais
  parecido). Não confunda com a similaridade de cosseno, em que maior = melhor.
- **Limite de tokens:** o MiniLM considera cerca de 256 tokens. Sinopses muito
  longas são truncadas; para textos maiores, o próximo passo seria dividir em
  chunks.
- **Dataset fora do Git:** dados grandes e públicos devem ser baixados, não
  versionados. Segredos e arquivos `.env` seguem a mesma regra.

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
