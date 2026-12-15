import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { bySize, genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { imageTypes } from "@/lib/schemas";
import { Badge, GenderBadge, SeasonBadge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";
import { formatSizeChart } from "@/lib/size-chart";
import { LinkDropdown } from "@/components/link-dropdown";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

const imageUrl = (p: { id: string; updatedAt: Date }) => `/api/patterns/${p.id}/image?v=${p.updatedAt.getTime()}`;

const waistSizeDraft = [
  ["62, 65", "62 이상 66.5 미만", "85, 90", "—"],
  ["68, 71", "66.5 이상 72.5 미만", "95", "J95~100"],
  ["74, 77", "72.5 이상 78.5 미만", "95~100", "J100~105"],
  ["80, 83", "78.5 이상 84.5 미만", "105", "J105~110"],
  ["86, 89", "84.5 이상 90.5 미만", "110", "J110~115"],
  ["92, 95", "90.5 이상 96.5 미만", "115", "J115~120"],
  ["98, 101", "96.5 이상 101 이하", "120", "—"],
];

// 국가기술표준원 2023년 아동·청소년 인체치수조사, 표 074·069의 평균(mm)을 cm로 환산.
const teenBodyAverages = [
  [10, "70.0", "79.2", "65.1", "75.6"],
  [11, "72.9", "82.5", "66.9", "78.3"],
  [12, "72.9", "84.9", "68.8", "81.4"],
  [13, "73.5", "87.4", "69.9", "83.5"],
  [14, "75.8", "92.1", "71.5", "85.6"],
  [15, "78.1", "93.5", "72.1", "85.7"],
  [16, "75.8", "95.2", "72.4", "87.1"],
  [17, "80.8", "97.6", "74.9", "88.4"],
  [18, "82.8", "99.6", "74.3", "88.2"],
  [19, "81.9", "99.8", "73.8", "88.1"],
];

const waistDraftItems = [
  { label: "치마", matches: (name: string) => name.endsWith("치마") },
  { label: "바지", matches: (name: string) => ["반고무줄바지", "바지"].includes(name) },
  { label: "셔츠", matches: (name: string) => name === "셔츠" },
  { label: "조끼", matches: (name: string) => name === "조끼" },
  { label: "재킷", matches: (name: string) => ["자켓", "재킷"].includes(name) },
  { label: "체육복 상·하의", matches: (name: string) => ["체육복 상의", "체육복 하의"].includes(name) },
];

function Select({ name, label, options, value }: { name: string; label: string; options: Record<string, string>; value?: string }) {
  return (
    <label className="flex flex-col gap-2 text-15 text-gray-700">
      {label}
      <select name={name} required defaultValue={value ?? ""} className={selectClass}>
        <option value="">선택</option>
        {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

export default async function PatternsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await staffPage();
  const { edit } = await searchParams;
  const [rows, alterationTypes] = await Promise.all([
    prisma.pattern.findMany({
      omit: { image: true },
      orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }],
      include: {
        products: { select: { skus: { select: { size: true } }, schools: { select: { school: { select: { id: true, name: true, year: true } } } } } },
        alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } },
        sizes: { orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.alterationType.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { patterns: true } } } }),
  ]);
  // 이미지 바이트는 목록에서 빼고, 있는지만 본다.
  const withImage = new Set(rows.filter((p) => p.imageType).map((p) => p.id));
  const editing = rows.find((p) => p.id === edit);
  const editingAlt = new Map(editing?.alterations.map((a) => [a.alterationTypeId, a.required ? "REQUIRED" : "OPTIONAL"]));
  const editingDraft = editing && waistDraftItems.find(({ matches }) => matches(editing.name));

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "image", header: "이미지", render: (p) => withImage.has(p.id)
        ? <a href={imageUrl(p)} target="_blank" rel="noreferrer"><img src={imageUrl(p)} alt={`${p.name} 패턴`} className="w-12 h-12 object-cover rounded-md border border-gray-200" /></a>
        : <span className="grid place-items-center w-12 h-12 rounded-md bg-gray-100 text-11 text-gray-400">없음</span>,
    },
    { key: "name", header: "패턴", render: (p) => <b className="font-semibold">{p.name}</b> },
    { key: "part", header: "상하의", render: (p) => partLabel[p.part] },
    { key: "gender", header: "성별", render: (p) => <GenderBadge gender={p.gender} /> },
    { key: "season", header: "계절", render: (p) => <SeasonBadge season={p.season} /> },
    {
      key: "alterations", header: "수선", render: (p) => p.alterations.length === 0 ? <span className="text-gray-400">불가</span> : (
        <div className="flex flex-wrap gap-1">
          {p.alterations.map((a) => <Badge key={a.alterationTypeId} size="small" variant={a.required ? "info" : "default"}>{a.alterationType.name} {a.required ? "필수" : "선택"}</Badge>)}
        </div>
      ),
    },
    {
      key: "sizes", header: "사이즈", render: (p) => {
        const sizes = [...new Set(p.products.flatMap(({ skus }) => skus.map(({ size }) => size)))].sort(bySize);
        const first = sizes[0];
        const last = sizes.at(-1);
        return (
          <div className="whitespace-nowrap">
            <div title={sizes.join(", ")}>
              {first === undefined ? "사이즈 없음" : first === last ? first : `${first} ~ ${last}`}
            </div>
            <small className="text-gray-500" title={formatSizeChart(p.sizes)}>
              {p.waistSizeChart ? "허리둘레 추천표 등록" : p.sizes.length ? `추천표 ${p.sizes.length}` : "추천표 미등록"}
            </small>
            {waistDraftItems.some(({ matches }) => matches(p.name)) && (
              <Link href={`/admin/catalog/patterns?edit=${p.id}#pattern-size-draft`} className="block text-12 text-primary-600 hover:underline">
                허리둘레 초안
              </Link>
            )}
          </div>
        );
      },
    },
    {
      // 패턴 하나를 여러 품목(학교별 상품)이 공유한다. 여기서 바꾼 내용이 미치는 범위를 숫자로 보여 주고, 품목 목록을 이 패턴으로 걸러 연다.
      key: "products", header: "사용 품목", render: (p) => p.products.length === 0
        ? <Badge size="small" variant="default">미사용</Badge>
        : <Link href={`/admin/catalog/products?pattern=${p.id}`} className="text-primary-600 hover:underline">{p.products.length}</Link>,
    },
    {
      // 학교는 2곳까지 바로 보이고, 나머지는 드롭다운으로
      key: "schools", header: "사용 학교", render: (p) => {
        const schools = [...new Map(p.products.flatMap(({ schools }) => schools.map(({ school }) => [school.id, school]))).values()]
          .sort((a, b) => a.name.localeCompare(b.name, "ko"));
        if (schools.length === 0) return <span className="text-gray-400">-</span>;
        const link = (s: (typeof schools)[number]) => ({ href: `/admin/catalog/schools/${s.id}`, label: `${s.name}(${s.year})` });
        return (
          <div className="flex flex-col items-start gap-0.5 whitespace-nowrap text-13">
            {schools.slice(0, 2).map((s) => <Link key={s.id} href={link(s).href} className="hover:text-primary-600 hover:underline">{link(s).label}</Link>)}
            {schools.length > 2 && <LinkDropdown label={`외 ${schools.length - 2}`} items={schools.slice(2).map(link)} />}
          </div>
        );
      },
    },
    {
      key: "action", header: "관리", render: (p) => (
        <div className="flex items-start gap-3">
          <Link href={`/admin/catalog/patterns?edit=${p.id}`} className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/patterns/${p.id}`} confirmText={`'${p.name}' 패턴을 삭제할까요?`} />
        </div>
      ),
    },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">패턴 관리</h1>
        <p className="mt-1 text-13 text-gray-500">옷본(패턴)을 상의·하의, 성별, 계절별로 등록합니다. 패턴 하나를 여러 학교의 품목이 함께 씁니다.</p>
        <p className="mt-0.5 text-13 text-gray-500">여기서 바꾼 이미지·수선·추천 사이즈표는 이 패턴을 쓰는 품목 모두에 적용됩니다. 판매 사이즈·가격은 <Link href="/admin/catalog/products" className="text-primary-600 hover:underline">품목</Link>에서 관리합니다.</p>
      </header>
      <details id="waist-size-draft" open={!editing} className="rounded-lg border border-gray-200 p-4">
        <summary className="cursor-pointer font-semibold text-gray-900">허리둘레 기준 사이즈 추천 초안</summary>
        <p className="mt-3 text-13 text-gray-600">
          치마·바지 기준은 몸의 허리둘레 실측값(cm)입니다. 원본 후보와 검토 기준입니다. 실제 적용값은 패턴별 주문 자동 추천 사이즈표에서 확인할 수 있습니다.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-13">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="p-2">원본 허리둘레 (cm)</th>
                <th scope="col" className="p-2">후보 조회 범위 (cm)</th>
                <th scope="col" className="p-2">셔츠·조끼·재킷·체육복 숫자 표기</th>
                <th scope="col" className="p-2">원본 J 표기</th>
              </tr>
            </thead>
            <tbody>
              {waistSizeDraft.map(([waist, range, numeric, jSize]) => (
                <tr key={waist} className="border-b border-gray-200">
                  <th scope="row" className="p-2 font-medium">{waist}</th>
                  <td className="p-2">{range}</td>
                  <td className="p-2">{numeric}</td>
                  <td className="p-2">{jSize}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="mt-4 space-y-2 text-13">
          {waistDraftItems.map(({ label, matches }) => (
            <div key={label}>
              <dt className="font-semibold">{label}</dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-1">
                {rows.filter((p) => p.products.length && matches(p.name)).map((p) => (
                  <Link key={p.id} href={`/admin/catalog/patterns?edit=${p.id}`} className="text-primary-600 hover:underline">
                    {p.name} ({seasonLabel[p.season]} · {genderLabel[p.gender]})
                  </Link>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-13 text-gray-600">
          62~101cm 사이의 빈 구간은 가장 가까운 원본 값의 행에서 후보를 확인합니다. 두 행과 거리가 같으면 윗호수 후보를 봅니다.
          범위 밖이거나 후보가 여러 개면 실측과 품목별 치수표로 확인합니다.
          하복 바지의 환산과 J 표기의 적용 품목은 공급처 치수표 확인이 필요합니다.
        </p>
        <details className="mt-4 border-t border-gray-200 pt-3">
          <summary className="cursor-pointer font-semibold">한국 10대 평균 허리·가슴둘레 (cm)</summary>
          <p className="mt-2 text-13 text-gray-600">
            연령별 평균은 초안 검토에 참고합니다. 주문에서 사용할 허리둘레는 학생의 키·몸무게와 기존 생년월일·성별로 추정합니다.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-13">
              <thead className="bg-gray-50">
                <tr>
                  {["만 나이", "남자 허리", "남자 가슴", "여자 허리", "여자 가슴"].map((heading) => (
                    <th key={heading} scope="col" className="p-2">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {teenBodyAverages.map(([age, ...averages]) => (
                  <tr key={age} className="border-b border-gray-200">
                    <th scope="row" className="p-2 font-medium">{age}세</th>
                    {averages.map((average, index) => <td key={index} className="p-2">{average}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-13 text-gray-600">
            국가기술표준원 제8차 인체치수조사(2023년 아동·청소년), 3차원 측정 가슴둘레(표 069)·허리둘레(표 074)의 평균을 mm에서 cm로 환산했습니다.{" "}
            <a href="https://sizekorea.kr/support/pds/view?bbsCntntsSeq=1326" className="text-primary-600 underline">사이즈코리아 공식 통계 자료</a>
          </p>
        </details>
      </details>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Table columns={columns} data={rows} getRowKey={(p) => p.id} emptyMessage="등록된 패턴이 없습니다." />
        <div className="flex flex-col gap-4 self-start">
          <ApiForm
            key={editing?.id ?? "new"}
            url={editing ? `/api/patterns/${editing.id}` : "/api/patterns"}
            method={editing ? "PATCH" : "POST"}
            title={editing ? "패턴 수정" : "패턴 추가"}
            submitLabel={editing ? "저장" : "추가"}
            cancelHref={editing && "/admin/catalog/patterns"}
            redirectTo={editing && "/admin/catalog/patterns"}
            multipart
          >
            <Input name="name" label="패턴 이름" placeholder="A형 재킷" size="sm" defaultValue={editing?.name} required fullWidth />
            <Select name="part" label="상하의" options={partLabel} value={editing?.part} />
            <div className="grid grid-cols-2 gap-3">
              <Select name="gender" label="성별" options={genderLabel} value={editing?.gender} />
              <Select name="season" label="계절" options={seasonLabel} value={editing?.season} />
            </div>
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              이미지 {editing && withImage.has(editing.id) && <span className="text-12 text-gray-500">새 파일을 고르면 교체됩니다.</span>}
              <input type="file" name="image" accept={imageTypes.join(",")} className="text-13 text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-gray-100 file:text-12" />
              <span className="text-12 text-gray-500">PNG, JPG, WEBP · 2MB 이하</span>
            </label>
            {editing && withImage.has(editing.id) && (
              <label className="flex items-center gap-2 text-13 text-gray-700">
                <input type="checkbox" name="removeImage" className="w-4 h-4" /> 기존 이미지 삭제
              </label>
            )}
            <fieldset className="flex flex-col gap-2 text-13 text-gray-700">
              <legend className="mb-1 text-15">수선</legend>
              {alterationTypes.length === 0 ? (
                <p className="text-12 text-gray-500">아래 &lsquo;수선 종류&rsquo;에서 먼저 수선을 추가해주세요.</p>
              ) : alterationTypes.map((t) => (
                <label key={t.id} className="flex items-center justify-between gap-3">
                  {t.name}
                  <select name={`alt-${t.id}`} defaultValue={editingAlt.get(t.id) ?? ""} className={selectClass.replace("w-full", "w-28")}>
                    <option value="">불가</option>
                    <option value="OPTIONAL">선택</option>
                    <option value="REQUIRED">필수</option>
                  </select>
                </label>
              ))}
              <p className="text-12 text-gray-500">필수 수선은 주문 시 자동으로 수선 대기로 들어갑니다(예: 바지 기장).</p>
            </fieldset>
            {editingDraft && (
              <section id="pattern-size-draft" className="rounded-lg border border-gray-200 p-3 text-13 text-gray-700">
                <h3 className="font-semibold">추천 사이즈표 · {editingDraft.label} 허리둘레 초안</h3>
                {editing?.name === "바지" ? (
                  <p className="mt-2">이 패턴의 판매 호수는 허리둘레 실측값과 달라 공급처 환산표가 필요합니다.</p>
                ) : (
                  <table className="mt-2 w-full">
                    <thead className="bg-gray-50">
                      <tr>
                        <th scope="col" className="p-2">허리둘레 (cm)</th>
                        <th scope="col" className="p-2">후보 호수</th>
                      </tr>
                    </thead>
                    <tbody>
                      {waistSizeDraft.map(([waist, range, numeric]) => (
                        <tr key={waist} className="border-b border-gray-200">
                          <th scope="row" className="p-2 font-medium">
                            {editingDraft.label === "치마" || editingDraft.label === "바지" ? waist : range}
                          </th>
                          <td className="p-2">{editingDraft.label === "치마" || editingDraft.label === "바지" ? waist : numeric}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-2 text-gray-600">이미지에서 정리한 후보입니다. 실제 주문에는 아래에 저장된 추천표가 사용됩니다.</p>
              </section>
            )}
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              주문 자동 추천 사이즈표 · 허리둘레
              <textarea name="waistSizeChart" rows={6} defaultValue={editing?.waistSizeChart} placeholder="66.5-72.5 95"
                className="px-2.5 py-2 text-13 font-mono text-gray-700 border border-gray-200 rounded-lg" />
              <span className="text-12 text-gray-500">학생의 키·몸무게로 추정한 허리둘레를 이 표에 대조합니다. 한 줄에 허리둘레 최소-최대(cm)와 후보 호수를 입력하세요. 후보는 작은 호수부터 공백으로 구분합니다. 판매 중인 후보 가운데 마지막 호수를 추천합니다.</span>
            </label>
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              주문 자동 추천 사이즈표 · 키·몸무게 <span className="text-12 text-gray-500">학생 키·몸무게로 주문 화면에서 사이즈를 추천합니다.</span>
              <textarea name="sizeChart" rows={6} defaultValue={editing ? formatSizeChart(editing.sizes) : ""} placeholder={"95 150-160 40-50\n100 160-170 50-60\n105 170-180"}
                className="px-2.5 py-2 text-13 font-mono text-gray-700 border border-gray-200 rounded-lg focus:outline-none focus:border-gray-400" />
              <span className="text-12 text-gray-500">한 줄에 한 사이즈, 작은 사이즈부터: <b>사이즈 키(cm) 몸무게(kg)</b>. 몸무게는 생략 가능, 엑셀에서 복사해 붙여도 됩니다. 사이즈 이름은 품목 사이즈와 같아야 추천됩니다.</span>
            </label>
          </ApiForm>

          <ApiForm url="/api/alteration-types" title="수선 종류" submitLabel="추가">
            {alterationTypes.length > 0 && (
              <ul className="flex flex-col gap-1.5 text-13 text-gray-700">
                {alterationTypes.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3">
                    <span>{t.name} <small className="text-gray-400">패턴 {t._count.patterns}개</small></span>
                    <DeleteButton url={`/api/alteration-types/${t.id}`} confirmText={`'${t.name}' 수선 종류를 삭제할까요?`} />
                  </li>
                ))}
              </ul>
            )}
            <Input name="name" label="새 수선 이름" placeholder="바지 기장" size="sm" required fullWidth />
          </ApiForm>
        </div>
      </section>
    </>
  );
}
