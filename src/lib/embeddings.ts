import { openai } from './openai';
import { db } from './db';

export async function generateEmbedding(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
    dimensions: 1536,
  });
  return response.data[0].embedding;
}

export async function chunkAndStoreDocument(
  documentId: string,
  content: string,
  metadata: Record<string, any> = {}
) {
  const CHUNK_SIZE = 1000;
  const OVERLAP = 200;
  
  const chunks = [];
  for (let i = 0; i < content.length; i += CHUNK_SIZE - OVERLAP) {
    const chunkText = content.slice(i, i + CHUNK_SIZE);
    if (chunkText.trim().length < 50) continue;
    
    chunks.push({
      content: chunkText,
      metadata: { ...metadata, startOffset: i },
    });
  }

  for (const chunk of chunks) {
    const embedding = await generateEmbedding(chunk.content);
    
    await db.documentChunk.create({
      data: {
        documentId,
        content: chunk.content,
        metadata: chunk.metadata,
        embedding: `[${embedding.join(',')}]` as any,
      },
    });
  }

  await db.document.update({
    where: { id: documentId },
    data: { status: 'ready' },
  });
}
