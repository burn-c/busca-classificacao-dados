# Busca semântica com filmes

Projeto de estudo da trilha de **Busca semântica e Classificação de Dados** que
implementa uma **busca semântica** sobre um catálogo de filmes usando
**embeddings locais** gerados pelo [Transformers.js](https://huggingface.co/docs/transformers.js).

Diferente de uma busca por palavras-chave, a consulta e os filmes são convertidos
em vetores (**embeddings**) e comparados por **similaridade de cosseno**. Assim, é
possível encontrar um filme descrevendo sua história com outras palavras.

## Stack

- **TypeScript 6** (ESM, executado diretamente pelo Node via type stripping)
- **Node.js 24+**
- **[@huggingface/transformers](https://huggingface.co/docs/transformers.js)** (modelo ONNX local)
- **pnpm**

## Como funciona

1. Lê o catálogo de `movies.json`.
2. Monta um texto de busca para cada filme (título, ano, gêneros e sinopse).
3. Gera um **embedding de 384 dimensões** para cada filme usando o
   `Xenova/all-MiniLM-L6-v2`.
4. Gera o embedding da consulta digitada pelo usuário.
5. Calcula a **similaridade de cosseno** entre a consulta e cada filme.
6. Ordena os resultados e mostra os **5 mais próximos**.

Todo o índice fica em memória — não há banco vetorial nem persistência de
embeddings. O objetivo é demonstrar o fluxo completo de uma busca semântica.

## Modelo utilizado

| Modelo | Execução | Dimensões | Pooling | Normalização |
| --- | --- | --- | --- | --- |
| [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2) | Local (ONNX, `q8`) | 384 | `mean` | L2 |

> O MiniLM é otimizado para **inglês**. O catálogo e as consultas do exemplo estão
> em inglês para obter melhores resultados. Para buscas em português, troque o
> modelo por uma opção multilíngue, como
> [`Xenova/paraphrase-multilingual-MiniLM-L12-v2`](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2).

## Pré-requisitos

- **Node.js 24+** (execução nativa de arquivos `.ts`)
- **pnpm**

Na primeira execução, o Transformers.js baixa o modelo quantizado para o cache
local (algumas dezenas de MB).

## Como rodar

```bash
# 1. Instalar as dependências
pnpm install

# 2. Rodar com a consulta padrão
pnpm start

# 3. Rodar com uma consulta personalizada
pnpm start -- "an animated movie about toys that come to life"
```

Sem argumentos, o script usa a consulta padrão:

```text
a thief who enters other people's dreams to steal secrets
```

### Exemplo de saída (CLI)

```text
Modelo: Xenova/all-MiniLM-L6-v2
Filmes indexados: 15
Consulta: "a thief who enters other people's dreams to steal secrets"

01. Inception (2010) — 0.5024
    Sci-Fi, Thriller
02. The Matrix (1999) — 0.2656
    Sci-Fi, Action
03. The Shawshank Redemption (1994) — 0.2360
    Drama
04. Her (2013) — 0.2170
    Romance, Sci-Fi
05. The Grand Budapest Hotel (2014) — 0.2133
    Comedy, Adventure
```

Outras consultas que funcionam bem com o catálogo de exemplo:

| Consulta | Primeiro resultado |
| --- | --- |
| `an animated movie about toys that come to life` | Toy Story |
| `a journey through space to find a new home for humanity` | Interstellar |
| `a story about dreams and stealing ideas` | Inception |

> A pontuação de cosseno fica entre `-1` e `1`. Quanto mais próxima de `1`, mais
> parecidos são os vetores. Os valores absolutos variam conforme o modelo e o
> texto; o que importa é a **ordem relativa** dos resultados.

## Interface web para testar cenários

Além do CLI, o projeto tem uma página local para testar a busca de forma
interativa:

```bash
pnpm serve
```

Acesse [http://localhost:3000](http://localhost:3000). A página permite:

- Buscar livremente e alternar entre **Top 3, 5, 10 ou 15**.
- Clicar em **sugestões de consulta** prontas.
- Rodar os **cenários de teste** e comparar o 1º resultado com o filme esperado
  (✓ passou / ✗ falhou).
- Ver a **latência** de cada busca e o **score de cosseno** de cada resultado.
- Consultar o **catálogo indexado** completo.
- Compartilhar a busca pela URL (`?q=...&limit=...`).

A API local expõe:

| Rota | Descrição |
| --- | --- |
| `GET /api/info` | Modelo, quantidade de filmes, catálogo e cenários |
| `GET /api/search?q=...&limit=5` | Resultados ranqueados para a consulta |

> A porta padrão é `3000`. Use `PORT=4000 pnpm serve` para trocar.

## Scripts

| Comando | Descrição |
| --- | --- |
| `pnpm start` | Executa a busca no terminal com a consulta padrão |
| `pnpm start -- "sua consulta"` | Executa a busca no terminal com uma consulta personalizada |
| `pnpm serve` | Sobe a interface web + API em `http://localhost:3000` |
| `pnpm typecheck` | Verifica os tipos com `tsc --noEmit` |

## Estrutura

```text
.
├── semantic_search.ts   # CLI de busca
├── server.ts            # Servidor HTTP (página + API JSON)
├── src/
│   ├── search.ts        # Indexação, embeddings e ranking
│   └── scenarios.ts     # Cenários de teste com resultado esperado
├── public/
│   ├── index.html       # Estrutura da interface web
│   ├── styles.css       # Estilos da interface
│   └── app.js           # Lógica da interface (JSDoc + @ts-check)
├── movies.json          # Catálogo de 15 filmes usado no exemplo
├── package.json         # Dependências e scripts
├── pnpm-lock.yaml       # Lockfile do pnpm
├── pnpm-workspace.yaml  # Builds nativos permitidos (onnxruntime-node, protobufjs)
├── tsconfig.json        # TypeScript estrito (ESM + type stripping)
└── README.md
```

## Notas de estudo

- **Busca semântica × busca por palavras-chave:** a consulta não precisa conter
  as mesmas palavras da sinopse; o modelo compara significado.
- **Embeddings em lote:** todos os filmes são processados em uma única chamada ao
  pipeline, o que é mais eficiente do que gerar um por um.
- **Normalização L2 + cosseno:** o pipeline já normaliza os vetores, e a
  similaridade de cosseno mede o ângulo entre eles.
- **Sem banco vetorial:** com 15 filmes, comparar todos os vetores em memória é
  suficiente. Em bases maiores, o próximo passo seria persistir os embeddings e
  usar um índice vetorial (pgvector, sqlite-vec, Qdrant etc.).
- **Validação do JSON:** o script valida o formato dos filmes antes de indexar,
  evitando erros silenciosos com dados incompletos.
- **JSDoc + `@ts-check`:** o `public/app.js` é JavaScript puro, mas os typedefs
  JSDoc permitem que o `tsc` valide os tipos da interface também. O comando
  `pnpm typecheck` cobre TypeScript e JavaScript.
- **Type stripping:** o Node executa `.ts` removendo os tipos, sem compilar. O
  `tsconfig.json` usa `erasableSyntaxOnly` para garantir compatibilidade.

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
