import type { Prisma, Season } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { itemState, seasonLabel } from "@/lib/presentation";
import { nameTagAttachmentTotal, nameTagBundleTotal } from "@/lib/name-tags";
import { EDITABLE_STATUSES } from "@/lib/orders";
import { DeliveryAddressInput } from "@/components/delivery-address-input";

// 매장에서 쓰던 종이 송장(학교·이름·연락처 + 동복/하복 품목표: 사이즈·수량·예약·비고)을 화면으로 옮긴 것.
// 어드민과 학생 주문 화면이 같이 쓴다. 학생에게는 예약·출고 칸과 키·몸무게를 보이지 않는다.
export const slipInclude = {
  student: { include: { school: { select: { id: true, name: true } } } },
  payments: { select: { amount: true } },
  items: { include: { sku: { include: { product: { select: { name: true, category: true, itemType: true, pattern: { select: { season: true } } } } } } }, orderBy: { id: "asc" } },
} as const satisfies Prisma.OrderInclude;
type SlipOrder = Prisma.OrderGetPayload<{ include: typeof slipInclude }>;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
// 저장된 숫자만 있는 번호(01012345678)를 송장처럼 끊어 보여 준다
const tel = (p: string | null) => p?.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") ?? "-";
const seasons: Season[] = ["WINTER", "SUMMER"];
const cell = "px-2.5 py-2 border-gray-300";
const label = `${cell} bg-gray-050 text-12 font-semibold text-gray-600 whitespace-nowrap`;

export async function OrderSlip({ order, staff }: { order: SlipOrder; staff: boolean }) {
  const { student } = order;
  const fromIds = order.items.flatMap((i) => i.exchangedFromProductId ?? []);
  const fromName = new Map((await prisma.product.findMany({ where: { id: { in: fromIds } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  // 상품 금액에서 나라 지원분을 빼고 택배비를 더한 것이 학생 결제 금액
  // 택배 품목이 있고 수령 완료·취소 전이면 택배비 아래에서 주소를 입력·변경한다(학생·스태프 모두)
  const addressEditable = order.items.some((i) => i.fulfillment === "DELIVERY") && EDITABLE_STATUSES.includes(order.status);
  const total = order.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const support = order.items.reduce((sum, i) => sum + i.supportedQty * i.unitPrice, 0);

  const bundleAmount = nameTagBundleTotal(order);
  const attachmentAmount = order.items.reduce((sum, item) => sum + nameTagAttachmentTotal(item), 0);

  const note = (i: SlipOrder["items"][number]) => [
    i.receivedQty >= i.quantity ? "수령 완료" : !staff && (i.stock === "RESERVED" ? "예약 · 입고 대기" : order.status === "PARTIALLY_RECEIVED" && "추후 수령"),
    i.exchangedFromProductId && `${fromName.get(i.exchangedFromProductId)} 대신`,
    i.fulfillment === "DELIVERY" && "택배",
    i.alteration !== "NOT_REQUIRED" && `수선${i.alterationNote ? ` ${i.alterationNote}` : ""}`,
    i.nameTagRequired && "학교 규정상 명찰 부착 필수",
    i.nameTagAttachmentQty > 0 ? `명찰 부착 ${i.nameTagAttachmentQty}벌` : i.nameTag !== "NOT_REQUIRED" && "명찰",
  ].filter(Boolean).join(" · ");

  return (
    <article className="overflow-hidden rounded-lg border border-gray-300 bg-white text-13 text-gray-900">
      <header className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-gray-300">
        <b className="text-14">주문서 <span className="ml-1 font-medium text-gray-500">{order.orderNumber}</span></b>
        <span className="text-12 text-gray-500">날짜 <b className="text-gray-900">{order.createdAt.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}</b></span>
      </header>

      <table className="w-full border-collapse">
        <tbody className="[&_td]:border-b [&_th]:border-b [&_th]:border-r">
          <tr><th className={label}>학교</th><td className={cell}>{student.school.name}</td><th className={`${label} border-l`}>출신학교</th><td className={cell}>{student.previousSchool ?? "-"}</td></tr>
          <tr>
            <th className={label}>이름</th>
            <td className={cell}><b>{student.name}</b></td>
            <th className={`${label} border-l`}>성별</th>
            <td className={cell}>
              {["남", "여"].map((g) => <span key={g} className={`inline-grid place-items-center w-6 h-6 mr-1 rounded-full text-12 ${student.gender === g ? "ring-1 ring-gray-900 font-bold" : "text-gray-400"}`}>{g}</span>)}
            </td>
          </tr>
          <tr><th className={label}>학생 연락처</th><td className={cell} colSpan={3}>{tel(student.phone)}</td></tr>
          <tr><th className={label}>보호자 연락처</th><td className={cell} colSpan={3}>{tel(student.guardianPhone)}</td></tr>
          {staff && (student.heightCm || student.weightKg) && <tr><th className={label}>키·몸무게</th><td className={cell} colSpan={3}>{student.heightCm ?? "-"}cm · {student.weightKg ?? "-"}kg</td></tr>}
        </tbody>
      </table>

      {seasons.map((season) => {
        const items = order.items.filter((i) => i.sku.product.pattern.season === season);
        if (items.length === 0) return null;
        return (
          <table key={season} className="w-full border-collapse">
            <thead>
              <tr className="[&_th]:border-b [&_th]:border-gray-300 bg-gray-050 text-12 text-gray-600">
                <th className={`${cell} text-left text-14 text-gray-900`}>{seasonLabel[season]}</th>
                <th className={`${cell} w-14`}>사이즈</th>
                <th className={`${cell} w-12`}>수량</th>
                {staff && <th className={`${cell} w-14`}>예약</th>}
                <th className={`${cell} w-20 text-right`}>금액</th>
                <th className={`${cell} w-24`}>비고</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b border-gray-200 last:border-gray-300">
                  <td className={`${cell} font-semibold`}>{i.sku.product.name}</td>
                  <td className={`${cell} text-center`}>{i.sku.size}</td>
                  <td className={`${cell} text-center`}>
                    {i.quantity}
                    {i.supportedQty > 0 && <small className="block text-11 text-primary-600 whitespace-nowrap">{i.supportedQty}개 지원</small>}
                  </td>
                  {staff && <td className={`${cell} text-center text-12`}>{itemState(order.status, i) === "예약(입고 대기)" && "입고 대기"}</td>}
                  <td className={`${cell} text-right whitespace-nowrap`}>{won((i.quantity - i.supportedQty) * i.unitPrice)}</td>
                  <td className={`${cell} text-center text-12 text-gray-600 break-keep`}>{note(i)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}

      <footer className="px-3 py-2.5 space-y-1 text-13 text-gray-600">
        {order.nameTagBundleQty > 0 && <p className="flex justify-between gap-2"><span>명찰 {order.nameTagBundleQty}묶음 · 총 {order.nameTagBundleQty * order.nameTagBundleSize}개</span><span>{won(bundleAmount)}</span></p>}
        {attachmentAmount > 0 && <p className="flex justify-between"><span>명찰 부착</span><span>{won(attachmentAmount)}</span></p>}
        {order.shippingFee > 0 && <p className="flex justify-between"><span>택배비</span><span>{won(order.shippingFee)}</span></p>}
        {addressEditable && <DeliveryAddressInput orderId={order.id} address={order.deliveryAddress} />}
        <p className="flex justify-between pt-1.5 border-t border-gray-200 text-14 font-semibold text-gray-900"><span>결제 금액</span><span>{won(total - support + order.shippingFee + bundleAmount + attachmentAmount)}</span></p>
        {!addressEditable && order.shippingFee > 0 && order.deliveryAddress && <p className="break-keep">배송지 {order.deliveryAddress}</p>}
      </footer>
    </article>
  );
}

