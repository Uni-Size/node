import Link from "next/link";
import type { GarmentPart, Season } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  genderLabel,
  partLabel,
  seasonLabel,
  selectClass,
} from "@/lib/presentation";
import { Button } from "@/components/ui/Button";
import { StockCell as Cell, type Stock } from "@/components/stock-cell";

export const dynamic = "force-dynamic";

const sum = (list: Stock[]) =>
  list.reduce(
    (t, s) => ({
      onHand: t.onHand + s.onHand,
      reserved: t.reserved + s.reserved,
    }),
    { onHand: 0, reserved: 0 },
  );
// "95", "100", "76", "M" 같은 사이즈를 숫자 우선으로 정렬
const bySize = (a: string, b: string) =>
  a.localeCompare(b, "ko", { numeric: true });

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ school?: string }>;
}) {
  const { school } = await searchParams;
  const [schools, products] = await Promise.all([
    prisma.school.findMany({
      orderBy: [{ year: "desc" }, { name: "asc" }],
      select: { id: true, name: true, year: true },
    }),
    prisma.product.findMany({
      where: school ? { schools: { some: { schoolId: school } } } : undefined,
      orderBy: { name: "asc" },
      include: {
        pattern: { select: { part: true, gender: true, season: true } },
        skus: {
          select: {
            id: true,
            size: true,
            inventory: {
              select: { onHand: true, reserved: true, version: true },
            },
          },
        },
      },
    }),
  ]);

  const rows = products.map((p) => ({
    ...p,
    stock: new Map(
      p.skus.map((s) => [
        s.size,
        {
          ...(s.inventory ?? { onHand: 0, reserved: 0, version: 0 }),
          skuId: s.id,
        },
      ]),
    ),
  }));

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">
          재고 관리
        </h1>
        <p className="mt-1 text-13 text-gray-500">
          품목 × 사이즈별 가용 재고입니다. 칸 아래 숫자는 <b>보유 / 예약</b>
          입니다. 사이즈 칸을 누르면 보유 수량을 고칠 수 있고, 늘리면 발주 대기 주문에 자동 배정됩니다.
        </p>
      </header>

      <section className="flex flex-wrap items-end justify-between gap-3 mt-7">
        <form className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-13 text-gray-700">
            학교
            <select
              name="school"
              defaultValue={school ?? ""}
              className={`${selectClass} w-60!`}
            >
              <option value="">전체 품목</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.year})
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" size="small" className="h-9!">
            보기
          </Button>
        </form>
        <ul className="flex flex-wrap gap-3 text-12 text-gray-600">
          <li className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-yellow-050 border border-yellow-200" />{" "}
            가용 0 (새 주문은 발주 대기)
          </li>
          <li className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-white border border-gray-200" />{" "}
            여유 있음
          </li>
        </ul>
      </section>

      {/* 1차: 동복/하복, 2차: 상의/하의(사이즈 체계가 달라 표를 나눈다) */}
      {(["WINTER", "SUMMER"] as Season[]).map((season) => {
        const seasonRows = rows.filter((r) => r.pattern.season === season);
        return (
          <section key={season} className="mt-8">
            <h2 className="mb-3 pb-2 text-18 font-bold text-gray-900 border-b border-gray-200">
              {seasonLabel[season]}{" "}
              <small className="text-12 font-normal text-gray-500">
                {seasonRows.length}개 품목
              </small>
            </h2>
            {seasonRows.length === 0 && (
              <p className="p-8 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">
                {seasonLabel[season]} 품목이 없습니다.
              </p>
            )}
            {(["TOP", "BOTTOM"] as GarmentPart[]).map((part) => {
              const group = seasonRows.filter((r) => r.pattern.part === part);
              if (group.length === 0) return null;
              const sizes = [
                ...new Set(group.flatMap((r) => [...r.stock.keys()])),
              ].sort(bySize);
              return (
                <div key={part} className="mt-4">
                  <h3 className="mb-2 text-15 font-semibold text-gray-800">
                    {partLabel[part]}{" "}
                    <small className="text-12 font-normal text-gray-500">
                      {group.length}개 품목
                    </small>
                  </h3>
                  <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                    <table className="w-full border-collapse text-13">
                      <thead className="bg-gray-100 text-gray-700">
                        <tr>
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-100 border-b border-gray-200 whitespace-nowrap">
                            품목
                          </th>
                          {sizes.map((size) => (
                            <th
                              key={size}
                              className="p-3 min-w-18 font-semibold border-b border-l border-gray-200"
                            >
                              {size}
                            </th>
                          ))}
                          <th className="p-3 min-w-18 font-semibold border-b border-l border-gray-200">
                            합계
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.map((r) => (
                          <tr key={r.id}>
                            <th className="sticky left-0 z-10 p-3 text-left font-normal bg-white border-b border-gray-100 whitespace-nowrap">
                              <Link
                                href={`/admin/catalog/products/${r.id}`}
                                className="font-semibold text-primary-600 hover:underline"
                              >
                                {r.name}
                              </Link>
                              <small className="block text-11 text-gray-500">
                                {genderLabel[r.pattern.gender]}
                              </small>
                            </th>
                            {sizes.map((size) => {
                              const stock = r.stock.get(size);
                              return (
                                <Cell
                                  key={size}
                                  stock={stock}
                                  edit={
                                    stock && {
                                      skuId: stock.skuId,
                                      version: stock.version,
                                      label: `${r.name} ${size}`,
                                    }
                                  }
                                />
                              );
                            })}
                            <Cell stock={sum([...r.stock.values()])} />
                          </tr>
                        ))}
                        <tr className="bg-gray-050">
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-050 whitespace-nowrap">
                            사이즈 합계
                          </th>
                          {sizes.map((size) => (
                            <Cell
                              key={size}
                              stock={sum(
                                group.flatMap((r) => r.stock.get(size) ?? []),
                              )}
                            />
                          ))}
                          <Cell
                            stock={sum(
                              group.flatMap((r) => [...r.stock.values()]),
                            )}
                          />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
