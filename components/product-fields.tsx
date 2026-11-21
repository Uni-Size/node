import Link from "next/link";
import { patternLabel, selectClass } from "@/lib/presentation";
import { Input } from "@/components/ui/Input";

type Pattern = Parameters<typeof patternLabel>[0] & { id: string };

export function ProductFields({ product, patterns }: { product?: { name: string; category: string; itemType: string; patternId: string }; patterns: Pattern[] }) {
  return (
    <>
      <Input name="name" label="품목 이름" placeholder="동복 재킷" size="sm" defaultValue={product?.name} required fullWidth />
      <div className="grid grid-cols-2 gap-3">
        <Input name="category" label="분류" placeholder="학생복" size="sm" defaultValue={product?.category} required fullWidth />
        <Input name="itemType" label="종류" placeholder="재킷" size="sm" defaultValue={product?.itemType} required fullWidth />
      </div>
      <label className="flex flex-col gap-2 text-15 text-gray-700">
        패턴
        <select name="patternId" required defaultValue={product?.patternId ?? ""} className={selectClass}>
          <option value="">선택</option>
          {patterns.map((p) => <option key={p.id} value={p.id}>{patternLabel(p)}</option>)}
        </select>
        {patterns.length === 0 && <span className="text-12 text-gray-500"><Link href="/admin/catalog/patterns" className="font-semibold text-primary-600">패턴 관리</Link>에서 먼저 패턴을 등록해주세요.</span>}
      </label>
    </>
  );
}
