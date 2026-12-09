import { ChromaClient } from "chromadb";

const chromaClient = new ChromaClient();

const collection = await chromaClient.getOrCreateCollection({
  name: "movies",
});

await collection.add({
  ids: ["1", "2", "3"],
  metadatas: [
    { title: "The Matrix", year: 1999, genres: ["Action", "Sci-Fi"] },
    { title: "Inception", year: 2010, genres: ["Action", "Adventure", "Sci-Fi"] },
    { title: "Interstellar", year: 2014, genres: ["Adventure", "Drama", "Sci-Fi"] },
  ],
  embeddings: [
    [0.1, 0.2, 0.3], // Embedding for The Matrix
    [0.4, 0.5, 0.6], // Embedding for Inception
    [0.7, 0.8, 0.9], // Embedding for Interstellar
  ],
});