import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { itemState, seasonLabel, stockLabel, uniformSeasons } from "@/lib/presentation";
import { nameTagAttachmentTotal, nameTagBundleTotal } from "@/lib/name-tags";
import { EDITABLE_STATUSES } from "@/lib/orders";
import { DeliveryAddressInput } from "@/components/delivery-address-input";
import { GenderBadge } from "@/components/ui/Badge";

// 매장에서 쓰던 종이 송장(학교·이름·연락처 + 동복/하복 품목표: 사이즈·수량·예약·비고)을 화면으로 옮긴 것.
// 어드민과 학생 주문 화면이 같이 쓴다. 학생에게는 금액, 예약·출고 칸과 키·몸무게를 보이지 않는다.
export const slipInclude = {
  student: { include: { school: { select: { id: true, name: true } } } },
  payments: { select: { amount: true } },
  items: { include: { sku: { include: { product: { select: { name: true, category: true, itemType: true, pattern: { select: { part: true, season: true } } } } } } }, orderBy: { id: "asc" } },
} as const satisfies Prisma.OrderInclude;
type SlipOrder = Prisma.OrderGetPayload<{ include: typeof slipInclude }>;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
// 저장된 숫자만 있는 번호(01012345678)를 송장처럼 끊어 보여 준다
const tel = (p: string | null) => p?.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") ?? "-";
const cell = "px-2.5 py-2 border-gray-300";
const itemCell = "px-1 py-2 border-gray-300 sm:px-2 paper:px-1!";
const label = `${cell} bg-gray-050 text-12 font-semibold text-gray-600 whitespace-nowrap`;

export async function OrderSlip({ order, staff }: { order: SlipOrder; staff: boolean }) {
  const { student } = order;
  const fromIds = order.items.flatMap((i) => i.exchangedFromProductId ?? []);
  const fromName = new Map((await prisma.product.findMany({ where: { id: { in: fromIds } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  // 상품 금액에서 나라 지원분을 빼고 명찰 비용을 더한다(택배비는 받지 않는다).
  // 택배 품목이 있으면 받을 주소만 기록한다: 수령 완료·취소 전이면 결제 금액 위에서 입력·변경(학생·스태프 모두), 그 뒤엔 배송지로 보여준다.
  const hasDelivery = order.items.some((i) => i.fulfillment === "DELIVERY");
  const addressEditable = hasDelivery && EDITABLE_STATUSES.includes(order.status);
  const total = order.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const support = order.items.reduce((sum, i) => sum + i.supportedQty * i.unitPrice, 0);

  const bundleAmount = nameTagBundleTotal(order);
  const attachmentAmount = order.items.reduce((sum, item) => sum + nameTagAttachmentTotal(item), 0);
  const hasNameTagPurchase = order.nameTagBundleQty > 0;
  const attachItems = order.items.filter((i) => i.nameTagAttachmentQty > 0 || i.nameTag !== "NOT_REQUIRED");
  const showNameTags = hasNameTagPurchase || attachItems.length > 0 || order.items.some((i) => i.nameTagRequired);
  const bringNameTags = !hasNameTagPurchase && attachmentAmount > 0;

  const note = (i: SlipOrder["items"][number]) => [
    i.receivedQty >= i.quantity ? "수령 완료" : !staff && (i.stock === "RESERVED" ? (i.sku.product.pattern.season === "SUMMER" ? "5월 예정" : "예약") : order.status === "PARTIALLY_RECEIVED" && "추후 수령"),
    i.exchangedFromProductId && `${fromName.get(i.exchangedFromProductId)} 대신`,
    i.fulfillment === "DELIVERY" && "택배",
    staff && i.alteration !== "NOT_REQUIRED" && `수선${i.alterationNote ? ` ${i.alterationNote}` : ""}`,
  ].filter(Boolean).join(" · ");

  return (
    <article className="overflow-hidden rounded-lg border paper:rounded-none paper:border-0 border-gray-300 bg-white text-13 text-gray-900">
      <header className="flex items-center justify-between gap-2 px-3 py-2.5 paper:pt-0 paper:pb-1 border-b border-gray-300">
        <b className="text-14">주문서 <span className="ml-1 font-medium text-gray-500">{order.orderNumber}</span></b>
        <span className="text-12 text-gray-500">날짜 <b className="text-gray-900">{order.createdAt.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}</b></span>
      </header>

      {/* 가로 라벨에서는 학생 정보를 한 줄에 세 칸씩 모아 품목 자리를 넓힌다 */}
      <table className="w-full border-collapse paper:block">
        <tbody className="[&_td]:border-b [&_th]:border-b [&_th]:border-r paper:-ml-px paper:grid paper:grid-cols-[auto_1fr_auto_1fr_auto_1fr] paper:[&_tr]:contents paper:[&_th]:border-l">
          <tr><th className={label}>학교</th><td className={cell}>{student.school.name}</td><th className={`${label} border-l`}>출신학교</th><td className={cell}>{student.previousSchool ?? "-"}</td></tr>
          <tr>
            <th className={label}>이름</th>
            <td className={cell}><b>{student.name}</b></td>
            <th className={`${label} border-l`}>성별</th>
            <td className={cell}>
              {staff
                ? ["남", "여"].map((g) => <span key={g} className={`inline-grid place-items-center w-6 h-6 mr-1 rounded-full text-12 ${student.gender === g ? "ring-1 ring-gray-900 font-bold paper:inline paper:ring-0" : "text-gray-400 paper:hidden"}`}>{g}</span>)
                : <GenderBadge gender={student.gender} />}
            </td>
          </tr>
          <tr><th className={label}>학생 연락처</th><td className={cell} colSpan={3}>{tel(student.phone)}</td></tr>
          <tr><th className={label}>보호자 연락처</th><td className={cell} colSpan={3}>{tel(student.guardianPhone)}</td></tr>
          {staff && (student.heightCm || student.weightKg) && <tr><th className={label}>키·몸무게</th><td className={`${cell} paper:col-span-5`} colSpan={3}>{student.heightCm ?? "-"}cm · {student.weightKg ?? "-"}kg</td></tr>}
        </tbody>
      </table>

      {order.items.length > 0 && (
        <table aria-label="교복 품목" className="w-full table-fixed border-collapse">
          {/* 칸 폭은 고정(table-fixed): 넘치는 글자는 옆 칸으로 삐져나간다. 학부모 화면은 PC에서도 폭 480px 틀 안이라
              화면 폭 기준(sm:)으로 칸을 줄이면 수량 칸이 "지원 N"보다 좁아져 글자가 틀어진다 → 학부모는 늘 좁은 화면 비율. */}
          <colgroup>
            {staff ? <>
              <col className="w-[19%] sm:w-[32%] paper:w-[29%]" />
              <col className="w-[12%] sm:w-[9%] paper:w-[7%]" />
              <col className="w-[10%] sm:w-[8%] paper:w-[11%]" />
              <col className="w-[13%] sm:w-[14%] paper:w-[13%]" />
              <col className="w-[11%] sm:w-[9%] paper:hidden" />
              <col className="w-[20%] sm:w-[14%] paper:w-[12%]" />
            </> : <>
              {/* 폭 360px 휴대폰(표 약 326px)에서도 수량 "지원 N"이 칸 안에 들어가는 비율 */}
              <col className="w-[30%]" />
              <col className="w-[16%]" />
              <col className="w-[14%]" />
              <col className="w-[20%]" />
            </>}
            <col />
          </colgroup>
          {uniformSeasons.map((season) => {
            const items = order.items.filter((i) => i.sku.product.pattern.season === season);
            if (items.length === 0) return null;
            return (
              <tbody key={season}>
                <tr className="[&_th]:border-b [&_th]:border-gray-300 bg-gray-050 text-12 text-gray-600">
                  <th scope="rowgroup" className={`${itemCell} text-14 text-gray-900`}>{seasonLabel[season]}</th>
                  <th scope="col" className={itemCell}>사이즈</th>
                  <th scope="col" className={itemCell}>수량</th>
                  <th scope="col" className={`${itemCell} break-keep`}>명찰 부착 안내</th>
                  {staff && <th scope="col" className={`${itemCell} paper:hidden`}>예약</th>}
                  {staff && <th scope="col" className={itemCell}>금액</th>}
                  <th scope="col" className={itemCell}>비고</th>
                </tr>
                {items.map((i) => {
                  const attachmentFee = nameTagAttachmentTotal(i);
                  return (
                    <tr key={i.id} className="align-middle border-b border-gray-200 last:border-gray-300">
                      <td className={`${itemCell} font-semibold [overflow-wrap:anywhere]`}>
                        {i.sku.product.name}
                        {i.nameTagRequired && <small className="block text-11 font-medium text-gray-600">명찰 필수</small>}
                        {!staff && i.alteration !== "NOT_REQUIRED" && i.alterationNote?.trim() && (
                          <small className="block whitespace-pre-line text-11 font-normal text-gray-600">{i.alterationNote}</small>
                        )}
                      </td>
                      <td className={`${itemCell} text-center`}>{i.sku.size}</td>
                      <td className={`${itemCell} text-center`}>
                        {/* 지원분이 있으면 위는 총 수량, 아래는 그중 지원 수량 */}
                        {i.supportedQty > 0 && <span className="mr-0.5 text-11 text-gray-500">총</span>}{i.quantity}
                        {i.supportedQty > 0 && <small className="block paper:inline paper:ml-1 whitespace-nowrap text-11 text-primary-600">지원 {i.supportedQty}</small>}
                      </td>
                      <td className={`${itemCell} text-center text-12 break-keep`}>
                        {/* 몇 벌인지는 아래 명찰 표의 부착 신청에 나온다 */}
                        {attachItems.includes(i) ? "명찰 부착" : <span className="text-gray-500">{i.nameTagRequired ? "미신청" : "-"}</span>}
                      </td>
                      {staff && <td className={`${itemCell} text-center text-12 break-keep paper:hidden`}>{itemState(order.status, i) === stockLabel.RESERVED && "입고 대기"}</td>}
                      {staff && <td className={`${itemCell} whitespace-nowrap`}>
                        {/* 인쇄물에서는 부착비를 빼고 아래 명찰 표에 따로 적는다 */}
                        <span className="paper:hidden">{won((i.quantity - i.supportedQty) * i.unitPrice + attachmentFee)}</span>
                        <span className="hidden paper:inline">{won((i.quantity - i.supportedQty) * i.unitPrice)}</span>
                        {attachmentFee > 0 && <small className="block paper:hidden whitespace-normal text-11 text-gray-500">부착 {won(attachmentFee)} 포함</small>}
                      </td>}
                      <td className={`${itemCell} text-center text-12 text-gray-600 break-keep`}>{note(i)}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      )}

      {showNameTags && (
        <table aria-label="명찰 구입·부착 내역" className="w-full border-collapse border-b border-gray-300">
          <tbody className="[&_th]:border-r [&_tr+tr>*]:border-t">
            <tr>
              <th scope="row" className={label}>명찰 구입</th>
              <td className={cell}>
                {hasNameTagPurchase
                  ? <><b>총 {order.nameTagBundleQty * order.nameTagBundleSize}개</b> <span className="text-12 text-gray-500">({order.nameTagBundleSize}개 × {order.nameTagBundleQty}묶음)</span></>
                  : "구입 안 함"}
                {staff && hasNameTagPurchase && <span className="ml-2 whitespace-nowrap">{won(bundleAmount)}</span>}
              </td>
            </tr>
            <tr>
              <th scope="row" className={label}>부착 신청</th>
              <td className={`${cell} break-keep`}>
                {attachItems.length === 0 ? "신청 없음" : (
                  <ul className="paper:flex paper:flex-wrap paper:justify-center paper:gap-x-3">
                    {attachItems.map((i) => <li key={i.id}>{i.sku.product.name}{i.nameTagAttachmentQty > 0 && <b> {i.nameTagAttachmentQty}벌</b>}</li>)}
                    {staff && attachmentAmount > 0 && <li className="hidden paper:block whitespace-nowrap">부착 금액 <b>{won(attachmentAmount)}</b></li>}
                  </ul>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      )}

      <footer className="empty:hidden px-3 py-2.5 paper:pt-1 paper:pb-0 paper:space-y-0 space-y-1 text-13 text-gray-600">
        {bringNameTags && <p className="break-keep">부착에 사용할 명찰은 매장에 가져와 주세요.</p>}
        {addressEditable && <DeliveryAddressInput orderId={order.id} address={order.deliveryAddress} />}
        {staff && <p className="flex justify-between pt-1.5 paper:pt-0 paper:border-t-0 border-t border-gray-200 text-14 font-semibold text-gray-900"><span>결제 금액</span><span>{won(total - support + bundleAmount + attachmentAmount)}</span></p>}
        {/* 입력칸이 떠 있는 동안에도 종이에는 주소가 글자로 나온다 */}
        {hasDelivery && order.deliveryAddress && <p className={`break-keep ${addressEditable ? "hidden paper:block" : ""}`}>배송지 {order.deliveryAddress}</p>}
      </footer>
    </article>
  );
}

