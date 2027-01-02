import { Sidebar } from "@/components/sidebar";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { queueCounts } from "@/lib/staff-queue";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  if (!user) redirect("/staff-login");
  const [waitingStudents, queues] = await Promise.all([
    prisma.student.count({ where: { admittedAt: null } }),
    queueCounts(),
  ]);
  return (
    <div className="min-h-screen bg-gray-050 print:min-h-0">
      <Sidebar user={{ name: user.name, role: user.role }} badges={{ "입장 승인": waitingStudents, ...queues }} />
      <div className="sm:ml-50 max-w-400 px-3.5 py-5 sm:px-10 sm:py-8 print:m-0 print:p-0">{children}</div>
    </div>
  );
}
