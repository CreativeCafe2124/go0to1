import { auth } from '@/app/(auth)/api/auth';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { notFound } from 'next/navigation';
import { MessageList } from '@/components/chat/message-list';
import { ChatInput } from '@/components/chat/chat-input';

export default async function NotebookPage({ params }: { params: { id: string } }) {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const notebook = await db.notebook.findFirst({
    where: { id: params.id, userId: session.user.id },
    include: {
      documents: {
        select: { title: true, status: true, createdAt: true }
      },
      conversations: {
        include: {
          messages: {
            orderBy: { createdAt: 'asc' }
          }
        },
        orderBy: { updatedAt: 'desc' },
        take: 1
      }
    }
  });

  if (!notebook) {
    notFound();
  }

  const latestConversation = notebook.conversations[0];
  const initialMessages = latestConversation?.messages.map(m => ({
    id: m.id,
    role: m.role as 'user' | 'assistant',
    content: m.content
  })) || [];

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="border-b bg-white p-4">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-2xl font-bold text-gray-900">{notebook.ticker}</h1>
          <p className="text-sm text-gray-500">{notebook.name}</p>
          <div className="flex gap-4 mt-2 text-xs text-gray-500">
            <span>{notebook.documents.length} documents</span>
            <span>{latestConversation ? `${latestConversation.messages.length} messages` : 'No conversations yet'}</span>
          </div>
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 overflow-hidden">
        <MessageList messages={initialMessages} isLoading={false} />
      </div>

      {/* Input - Client Component */}
      <ChatInputWrapper notebookId={params.id} initialMessages={initialMessages} />
    </div>
  );
}

// Client wrapper for chat functionality
'use client';

import { useChat } from 'ai/react';
import { useEffect, useRef } from 'react';

function ChatInputWrapper({ notebookId, initialMessages }: { notebookId: string, initialMessages: any[] }) {
  const { messages, input, handleInputChange, handleSubmit, isLoading, setMessages } = useChat({
    api: '/api/chat',
    body: { notebookId },
    initialMessages,
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4">
        <MessageList messages={messages} isLoading={isLoading} />
        <div ref={messagesEndRef} />
      </div>
      <ChatInput 
        input={input} 
        handleInputChange={handleInputChange} 
        handleSubmit={handleSubmit} 
        isLoading={isLoading} 
      />
    </>
  );
}
