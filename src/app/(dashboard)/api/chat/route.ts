import { openai } from '@/lib/openai';
import { db } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/app/(auth)/api/auth';

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const { message, notebookId, conversationId } = await req.json();

    if (!message || !notebookId) {
      return new NextResponse('Missing message or notebookId', { status: 400 });
    }

    const notebook = await db.notebook.findFirst({
      where: { id: notebookId, userId: session.user.id },
    });
    if (!notebook) {
      return new NextResponse('Notebook not found', { status: 404 });
    }

    // Generate embedding for the query
    const embeddingResp = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: message,
      dimensions: 1536,
    });
    const queryVector = `[${embeddingResp.data[0].embedding.join(',')}]`;

    // Vector similarity search
    const similarChunks: any[] = await db.$queryRaw`
      SELECT id, content, metadata, embedding <=> ${queryVector}::vector AS similarity
      FROM "DocumentChunk"
      WHERE "documentId" IN (
        SELECT id FROM "Document" WHERE "notebookId" = ${notebookId} AND status = 'ready'
      )
      ORDER BY similarity ASC
      LIMIT 5
    `;

    if (similarChunks.length === 0) {
      return new NextResponse(
        JSON.stringify({ 
          error: 'No relevant documents found. Please upload SEC filings first.',
          suggestions: [
            'Upload the latest 10-K annual report',
            'Add recent 10-Q quarterly reports',
            'Include earnings call transcripts'
          ]
        }), 
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Build context from retrieved chunks
    const contextText = similarChunks.map((c: any) => 
      `[Source: Page ${c.metadata?.page || 'N/A'}] ${c.content}`
    ).join('\n\n');

    const systemPrompt = `You are ThesisAI, an expert financial analyst assistant specializing in SEC filings analysis.

IMPORTANT RULES:
1. Answer ONLY using the provided context from SEC filings and official documents.
2. If the answer is not in the context, explicitly state "I cannot find this information in the uploaded documents."
3. Always cite your sources by mentioning the document section or page number when available.
4. Never make price predictions or give buy/sell recommendations.
5. Include the standard disclaimer: "This is not financial advice. Always do your own research."
6. Be precise, factual, and avoid speculation.

Context from uploaded documents:
${contextText}

Remember: Your role is to help investors understand company fundamentals through documented facts, not opinions.`;

    // Create or get conversation
    let convId = conversationId;
    if (!convId) {
      const conv = await db.conversation.create({
        data: {
          notebookId,
          userId: session.user.id,
          title: message.slice(0, 50) + (message.length > 50 ? '...' : ''),
          messages: {
            create: { role: 'user', content: message }
          }
        }
      });
      convId = conv.id;
    } else {
      // Verify conversation belongs to user
      const conv = await db.conversation.findFirst({
        where: { id: convId, userId: session.user.id }
      });
      if (!conv) {
        return new NextResponse('Conversation not found', { status: 404 });
      }
      
      await db.message.create({
        data: { conversationId: convId, role: 'user', content: message }
      });
    }

    // Stream response from OpenAI
    const stream = await openai.chat.completions.create({
      model: 'gpt-4-turbo',
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message }
      ],
      temperature: 0.3,
      max_tokens: 1500,
    });

    const encoder = new TextEncoder();
    
    const readableStream = new ReadableStream({
      async start(controller) {
        const reader = stream[Symbol.asyncIterator]();
        let fullResponse = '';

        try {
          while (true) {
            const { done, value } = await reader.next();
            if (done) break;

            const chunk = value.choices[0]?.delta?.content || '';
            if (chunk) {
              fullResponse += chunk;
              controller.enqueue(encoder.encode(chunk));
            }
          }

          // Save assistant message after stream completes
          if (fullResponse) {
            const savedMsg = await db.message.create({
              data: {
                conversationId: convId!,
                role: 'assistant',
                content: fullResponse,
              }
            });

            // Create citations for all used chunks
            for (const chunk of similarChunks) {
              await db.citation.create({
                data: {
                  messageId: savedMsg.id,
                  chunkId: chunk.id,
                  quote: chunk.content.substring(0, 200) + (chunk.content.length > 200 ? '...' : ''),
                  pageNumber: chunk.metadata?.page || null
                }
              });
            }
          }
        } catch (error) {
          console.error('Stream processing error:', error);
          controller.error(error);
        } finally {
          controller.close();
        }
      }
    });

    return new Response(readableStream, {
      headers: { 
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
      }
    });

  } catch (error) {
    console.error('Chat API Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Internal server error';
    return new NextResponse(
      JSON.stringify({ error: errorMessage }), 
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
