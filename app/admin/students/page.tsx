import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { loadSchoolFilter } from "@/lib/school-filter";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { SchoolFilter } from "@/components/school-filter";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

// 입장 대기: 사이트에서 등록을 마친 학생. 스태프가 승인하면 학생 화면이 사이즈 선택으로 바뀐다.
export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const { schools, school, schoolId } = await loadSchoolFilter((await searchParams).school);
  const bySchool = schoolId ? { schoolId } : {};
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const [waiting, admitted] = await Promise.all([
    prisma.student.findMany({ where: { ...bySchool, admittedAt: null }, orderBy: { createdAt: "asc" }, include: { school: { select: { name: true } } } }),
    prisma.student.findMany({ where: { ...bySchool, admittedAt: { gte: startOfDay } }, orderBy: { admittedAt: "desc" }, include: { school: { select: { name: true } }, orders: { select: { id: true, orderNumber: true }, orderBy: { createdAt: "desc" }, take: 1 } } }),
  ]);
  type Student = (typeof waiting)[number];
  const base: Column<Student>[] = [
    { key: "name", header: "학생", render: (s) => <div className="whitespace-nowrap"><b className="font-semibold">{s.name}</b> <small className="text-gray-500">{s.gender}</small><small className="block text-11 text-gray-500">{s.school.name}</small></div> },
    { key: "body", header: "키·몸무게", render: (s) => <span className="whitespace-nowrap">{s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg</span> },
    { key: "phone", header: "보호자", render: (s) => s.guardianPhone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") },
  ];
  const waitingColumns: Column<Student>[] = [
    ...base,
    { key: "at", header: "등록", render: (s) => <span className="whitespace-nowrap text-12 text-gray-500">{time(s.createdAt)}</span> },
    { key: "action", header: "", render: (s) => <ApiButton url={`/api/students/${s.id}/admit`} label="입장 승인" /> },
  ];
  const admittedColumns: Column<(typeof admitted)[number]>[] = [
    ...base,
    { key: "at", header: "입장", render: (s) => <span className="whitespace-nowrap text-12 text-gray-500">{time(s.admittedAt!)}</span> },
    { key: "order", header: "주문", render: (s) => s.orders[0] ? <Link href={`/admin/orders/${s.orders[0].id}`} className="font-semibold text-primary-600 hover:underline">{s.orders[0].orderNumber}</Link> : <span className="text-12 text-gray-400">사이즈 선택 중</span> },
  ];

  return (
    <>
      <AutoRefresh seconds={10} />
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">학생 관리{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
        <p className="mt-1 text-13 text-gray-500">사이트에서 등록한 학생을 확인하고 매장 입장을 승인합니다. 승인하면 학생 화면에서 사이즈를 고를 수 있습니다. 10초마다 새로고침됩니다.</p>
      </header>
      <div className="flex justify-end mt-7"><SchoolFilter schools={schools} value={schoolId} /></div>
      <h2 className="mt-3 mb-3 text-16 font-semibold text-gray-900">입장 대기 <span className="text-primary-600">{waiting.length}</span></h2>
      <Table columns={waitingColumns} data={waiting} getRowKey={(s) => s.id} emptyMessage="입장을 기다리는 학생이 없습니다." />
      <h2 className="mt-8 mb-3 text-16 font-semibold text-gray-900">오늘 입장 <span className="text-gray-500">{admitted.length}</span></h2>
      <Table columns={admittedColumns} data={admitted} getRowKey={(s) => s.id} emptyMessage="오늘 입장한 학생이 없습니다." />
    </>
  );
}
