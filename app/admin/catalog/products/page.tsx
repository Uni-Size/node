import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Table, type Column } from "@/components/ui/Table";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  await staffPage();
  const [schools, unassigned] = await Promise.all([
    prisma.school.findMany({
      orderBy: [{ year: "desc" }, { name: "asc" }],
      select: { id: true, name: true, year: true, _count: { select: { products: true } } },
    }),
    prisma.product.findMany({
      where: { schools: { none: {} } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const columns: Column<(typeof schools)[number]>[] = [
    { key: "school", header: "학교", render: (school) => (
      <Link href={`/admin/catalog/schools/${school.id}`} className="font-semibold text-primary-600 hover:underline">
        {school.name}
      </Link>
    ) },
    { key: "year", header: "학년도", render: (school) => `${school.year}학년도` },
    { key: "count", header: "판매 품목", align: "right", render: (school) => `${school._count.products}개` },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">학교별 품목 관리</h1>
        <p className="mt-1 text-13 text-gray-500">학교를 선택해 판매 품목, 가격, 지원 수량을 관리합니다.</p>
      </header>
      <section className="mt-7">
        <Table columns={columns} data={schools} getRowKey={(school) => school.id} emptyMessage="등록된 학교가 없습니다." />
      </section>
      {unassigned.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-16 font-semibold text-gray-900">학교 미지정 품목</h2>
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-13">
            {unassigned.map((product) => (
              <li key={product.id}>
                <Link href={`/admin/catalog/products/${product.id}`} className="font-semibold text-primary-600 hover:underline">{product.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
