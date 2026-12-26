import AdminSidebar from '@/components/AdminSidebar';
import { auth } from '@/auth';
import prisma from '@/lib/db';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.email) {
    redirect('/auth/login');
  }
  const dbUser = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true },
  });
  if (!dbUser || dbUser.role !== 'ADMIN') {
    redirect('/dashboard');
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#0D1117] text-slate-800 dark:text-[#E6EDF3] relative z-50">
      {/* Sidebar + Mobile Top Drawer */}
      <AdminSidebar />
      
      {/* Main Content */}
      <div className="flex-1 overflow-x-hidden px-4 pb-8 pt-20 md:p-10 ml-0 md:ml-64">
        {children}
      </div>
    </div>
  );
}
