import { auth } from '@/app/(auth)/api/auth';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import Link from 'next/link';
import { PlusCircle, BookOpen, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const notebooks = await db.notebook.findMany({
    where: { userId: session.user.id },
    include: {
      documents: {
        select: { status: true }
      },
      conversations: {
        select: { id: true }
      }
    },
    orderBy: { updatedAt: 'desc' }
  });

  const stats = {
    totalNotebooks: notebooks.length,
    totalDocuments: notebooks.reduce((acc, n) => acc + n.documents.length, 0),
    totalConversations: notebooks.reduce((acc, n) => acc + n.conversations.length, 0)
  };

  return (
    <div className="space-y-8">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-3xl font-bold text-gray-900">Your Research Hub</h2>
          <p className="text-gray-500 mt-1">Track and analyze your stock investments</p>
        </div>
        <Link href="/notebook/new">
          <Button className="gap-2">
            <PlusCircle className="h-5 w-5" />
            Add Stock
          </Button>
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Stocks Tracked</CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalNotebooks}</div>
            <p className="text-xs text-muted-foreground">Active notebooks</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Documents Analyzed</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalDocuments}</div>
            <p className="text-xs text-muted-foreground">10-Ks, 10-Qs, transcripts</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Research Sessions</CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalConversations}</div>
            <p className="text-xs text-muted-foreground">Total Q&A sessions</p>
          </CardContent>
        </Card>
      </div>

      {/* Notebooks List */}
      <div>
        <h3 className="text-xl font-semibold mb-4">Your Stock Notebooks</h3>
        {notebooks.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="pt-6 text-center py-12">
              <BookOpen className="h-12 w-12 mx-auto text-gray-400 mb-4" />
              <h4 className="text-lg font-medium text-gray-900 mb-2">No stocks tracked yet</h4>
              <p className="text-gray-500 mb-4">Create your first notebook to start analyzing SEC filings</p>
              <Link href="/notebook/new">
                <Button>Add Your First Stock</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {notebooks.map((notebook) => (
              <Link key={notebook.id} href={`/notebook/${notebook.id}`}>
                <Card className="hover:shadow-md transition-shadow cursor-pointer h-full">
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle className="text-lg">{notebook.ticker}</CardTitle>
                        <CardDescription>{notebook.name}</CardDescription>
                      </div>
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full">
                        {notebook.documents.filter(d => d.status === 'ready').length} docs
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-sm text-gray-500">
                      {notebook.conversations.length} conversations • Updated {new Date(notebook.updatedAt).toLocaleDateString()}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
