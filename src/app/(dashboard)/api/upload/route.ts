import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/app/(auth)/api/auth';
import { db } from '@/lib/db';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { chunkAndStoreDocument } from '@/lib/embeddings';
import pdfParse from 'pdf-parse';

export const config = {
  api: { bodyParser: false },
};

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const notebookId = formData.get('notebookId') as string;
    const title = (formData.get('title') as string) || file.name;

    if (!file || !notebookId) {
      return new NextResponse('Missing file or notebook ID', { status: 400 });
    }

    // Validate file type
    const allowedTypes = ['application/pdf', 'text/plain', 'text/markdown'];
    if (!allowedTypes.includes(file.type)) {
      return new NextResponse(
        JSON.stringify({ error: 'Unsupported file type. Please upload PDF or TXT files.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Validate file size (max 10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return new NextResponse(
        JSON.stringify({ error: 'File too large. Maximum size is 10MB.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Verify notebook ownership
    const notebook = await db.notebook.findFirst({
      where: { id: notebookId, userId: session.user.id }
    });
    if (!notebook) {
      return new NextResponse('Notebook not found', { status: 404 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const fileName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
    const filePath = join(process.cwd(), 'public', 'uploads', fileName);
    
    // Ensure uploads directory exists
    await mkdir(join(process.cwd(), 'public', 'uploads'), { recursive: true });
    await writeFile(filePath, buffer);

    // Create document record
    const doc = await db.document.create({
      data: {
        notebookId,
        title,
        fileType: file.type,
        fileSize: buffer.length,
        status: 'processing'
      }
    });

    // Process document in background (in production, use a job queue)
    try {
      let textContent = "";
      
      if (file.type === 'application/pdf') {
        const data = await pdfParse(buffer);
        textContent = data.text;
      } else {
        textContent = buffer.toString('utf-8');
      }

      if (!textContent.trim()) {
        throw new Error('Document appears to be empty');
      }

      await chunkAndStoreDocument(doc.id, textContent, { 
        fileName: file.name,
        uploadedAt: new Date().toISOString()
      });
      
      return NextResponse.json({ 
        success: true, 
        documentId: doc.id,
        message: 'Document processed successfully'
      });
    } catch (processingError) {
      console.error('Document processing failed:', processingError);
      await db.document.update({
        where: { id: doc.id },
        data: { status: 'error' }
      });
      
      return NextResponse.json(
        { 
          success: false, 
          error: 'Failed to process document. Please ensure the PDF is not corrupted.',
          documentId: doc.id
        },
        { status: 500 }
      );
    }

  } catch (error) {
    console.error('Upload API Error:', error);
    return new NextResponse(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
