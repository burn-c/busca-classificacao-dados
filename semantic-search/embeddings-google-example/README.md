# Embeddings com Google Gemini + Transformers.js

Projeto de estudo da trilha de **Busca semântica e Classificação de Dados** da
pós-graduação **Full-Stack com IA**, que compara **embeddings de texto gerados
localmente** (Hugging Face Transformers.js) com os **embeddings do Google
Gemini** (`gemini-embedding-001`).

O objetivo é entender, na prática, como vetores de embeddings representam
significado: frases parecidas ficam próximas no espaço vetorial, e a
**similaridade de cosseno** mede essa proximidade com um número entre `-1` e `1`.

## Stack

- **TypeScript 6** (ESM, executado diretamente pelo Node via type stripping)
- **Node.js 24+**
- **[@huggingface/transformers](https://huggingface.co/docs/transformers.js)** (modelos ONNX locais)
- **[@google/genai](https://github.com/googleapis/js-genai)** (SDK do Gemini)
- **pnpm**

## Modelos utilizados

| Modelo | Execução | Dimensões | Uso no exemplo |
| --- | --- | --- | --- |
| [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2) | Local (ONNX, `q8`) | 384 | Embeddings de texto |
| [`Xenova/clip-vit-base-patch32`](https://huggingface.co/Xenova/clip-vit-base-patch32) | Local (ONNX, `q8`) | 512 | Embeddings de imagem (CLIP) |
| [`gemini-embedding-001`](https://ai.google.dev/gemini-api/docs/embeddings) | API do Google | 3072 | Embeddings de texto |

> O modelo `text-embedding-004`, usado em exemplos antigos, foi **desativado em
> 14/01/2026**. O substituto recomendado pela Google é o `gemini-embedding-001`.

## O que o script faz

- Carrega os pipelines da Hugging Face **sob demanda** (o modelo só é baixado na
  primeira chamada e é reaproveitado nas seguintes).
- Gera embeddings em lote para os textos do exemplo e calcula a similaridade de
  cosseno entre pares de frases.
- Compara os resultados do modelo local com os do Google.
- Valida as dimensões antes de comparar vetores, evitando comparar embeddings de
  modelos diferentes por engano.
- Expõe helpers para **texto** (`embedText`, `embedTexts`), **imagem**
  (`embedImage`) e **Google** (`embedWithGoogle`, `embedManyWithGoogle`).

## Pré-requisitos

- **Node.js 24+** (execução nativa de arquivos `.ts`)
- **pnpm**
- Uma **API key** do Google AI Studio (opcional, apenas para a parte do Gemini):
  <https://aistudio.google.com/apikey>

## Como rodar localmente

```bash
# 1. Instalar as dependências
pnpm install

# 2. (Opcional) Configurar a chave do Google
cp .env.example .env
# Preencha GOOGLE_GEN_AI_API_KEY no .env (ou exporte a variável no shell)

# 3. Executar o exemplo
pnpm start
```

Sem a `GOOGLE_GEN_AI_API_KEY`, o script roda apenas os embeddings locais e avisa
que a etapa do Google foi pulada. Na primeira execução, o Transformers.js baixa
o modelo MiniLM quantizado (algumas dezenas de MB) para o cache local.

## Saída esperada

```text
Hugging Face · Xenova/all-MiniLM-L6-v2 (local)
  0.4355  "olá, tudo bem?" ↔ "oi, meu nome é arthur"
  0.3249  "olá, tudo bem?" ↔ "eu gosto de pizza"
  0.5571  "olá, tudo bem?" ↔ "bom dia, como vai você?"

GOOGLE_GEN_AI_API_KEY não definida; pulando os embeddings do Google.
```

Com a chave configurada, um segundo bloco é impresso com os resultados do
`gemini-embedding-001`. Os valores variam entre modelos — o que importa é a
**ordem relativa**: frases relacionadas devem ter similaridade maior.

## Scripts

| Comando | Descrição |
| --- | --- |
| `pnpm start` | Executa o exemplo (`node embeddings.ts`) |
| `pnpm typecheck` | Verifica os tipos com `tsc --noEmit` |

## Estrutura

```text
.
├── embeddings.ts        # Pipelines locais, cliente do Gemini e demo de similaridade
├── package.json         # Dependências e scripts
├── pnpm-lock.yaml       # Lockfile do pnpm
├── pnpm-workspace.yaml  # Builds nativos permitidos (onnxruntime-node, protobufjs)
├── tsconfig.json        # TypeScript estrito (ESM + type stripping)
├── .env.example         # Modelo da variável GOOGLE_GEN_AI_API_KEY
├── .gitignore
└── README.md
```

## Notas de estudo

- **Embeddings de modelos diferentes não são comparáveis.** MiniLM (384d),
  CLIP (512d) e Gemini (3072d) vivem em espaços vetoriais distintos. Por isso o
  helper `cosineSimilarity` valida o tamanho dos vetores antes do cálculo.
- **Similaridade de cosseno** mede o ângulo entre os vetores, não a distância
  absoluta. `1` indica mesma direção, `0` indica ortogonalidade e `-1` direções
  opostas.
- **`taskType` importa no Gemini.** O exemplo usa `SEMANTIC_SIMILARITY`, mas a
  API também aceita `RETRIEVAL_DOCUMENT`, `RETRIEVAL_QUERY`, `CLASSIFICATION`
  e `CLUSTERING`. Em busca semântica, use o par documento/consulta correto.
- **Redução de dimensionalidade:** o `gemini-embedding-001` permite
  `outputDimensionality` (por exemplo, `768`) para economizar armazenamento,
  mantendo boa parte da qualidade.
- **O MiniLM é majoritariamente treinado em inglês.** As frases em português
  funcionam para demonstrar o conceito, mas para produção em pt-BR vale testar
  um modelo multilíngue como
  [`Xenova/paraphrase-multilingual-MiniLM-L12-v2`](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2).
- **Type stripping:** o Node executa `.ts` removendo os tipos, sem compilar. O
  `tsconfig.json` usa `erasableSyntaxOnly` para garantir que o código não use
  sintaxe que dependa de transpilação (enums, namespaces, etc.).

---

Made with 🔥 by Carlos Oliveira (BurN) - [My linkedin](https://www.linkedin.com/in/carlosoliveiradev/)!
