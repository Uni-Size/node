import { logStaffView } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { loadSchoolFilter } from "@/lib/school-filter";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { SchoolFilter } from "@/components/school-filter";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

// 입장 승인: 사이트에서 등록을 마친 학생(입장 대기). 스태프가 승인하면 학생 화면이 사이즈 선택으로 바뀐다. 먼저 온 순서.
export default async function AdmissionPage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams;
  await logStaffView("/admin/admission", params);
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const waiting = await prisma.student.findMany({
    where: { admittedAt: null, ...(schoolId && { schoolId }) }, orderBy: { createdAt: "asc" },
    include: { school: { select: { name: true } } },
  });

  const columns: Column<(typeof waiting)[number]>[] = [
    { key: "name", header: "학생", render: (s) => <div className="whitespace-nowrap"><b className="font-semibold">{s.name}</b> <small className="text-gray-500">{s.gender}</small><small className="block text-11 text-gray-500">{s.school.name}</small></div> },
    { key: "body", header: "키·몸무게", render: (s) => <span className="whitespace-nowrap">{s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg</span> },
    { key: "phone", header: "보호자", render: (s) => tel(s.guardianPhone) },
    { key: "at", header: "등록", render: (s) => <span className="whitespace-nowrap text-12 text-gray-500">{time(s.createdAt)}</span> },
    { key: "action", header: "", render: (s) => <ApiButton url={`/api/students/${s.id}/admit`} label="입장 승인" /> },
  ];

  return (
    <>
      <AutoRefresh seconds={10} />
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">입장 승인{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
        <p className="mt-1 text-13 text-gray-500">사이트에서 등록한 학생의 매장 입장을 승인합니다. 승인하면 학생 화면에서 사이즈를 고를 수 있습니다. 10초마다 새로고침됩니다.</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-7 mb-3">
        <h2 className="text-16 font-semibold text-gray-900">입장 대기 <span className="text-primary-600">{waiting.length}</span></h2>
        <SchoolFilter schools={schools} value={schoolId} />
      </div>
      <Table columns={columns} data={waiting} getRowKey={(s) => s.id} emptyMessage="입장을 기다리는 학생이 없습니다." />
    </>
  );
}
