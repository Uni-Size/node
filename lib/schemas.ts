import { GarmentPart, PatternGender, Season, WorkStatus } from "@prisma/client";
import { z } from "zod";
import { PAYMENT_METHODS, REFUND_METHODS } from "./presentation";

// 폼(FormData) 값 기준 스키마: 숫자는 문자열로, 체크박스는 "on" 또는 없음으로 들어온다.
// 빈 날짜 칸은 null로 저장한다(수정 시 측정 기간 지우기 가능).
const optionalDate = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.date().nullable());
// 받침 유무로 조사 고르기: "이름" → 이름을/이름은, "사이즈" → 사이즈를/사이즈는
const hasBatchim = (word: string) => { const c = word.charCodeAt(word.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 !== 0; };
// 칸 자체가 빠지면(undefined) min보다 먼저 타입 검사에서 걸리므로 같은 메시지를 준다.
const text = (label: string, max = 50) =>
  z.string({ message: `${label}${hasBatchim(label) ? "을" : "를"} 입력해주세요.` }).trim()
    .min(1, `${label}${hasBatchim(label) ? "을" : "를"} 입력해주세요.`)
    .max(max, `${label}${hasBatchim(label) ? "은" : "는"} ${max}자까지 입력할 수 있습니다.`);

export const schoolSchema = z.object({
  name: z.string().trim().min(2, "학교 이름은 2자 이상 입력해주세요.").max(50, "학교 이름은 50자까지 입력할 수 있습니다."),
  year: z.coerce.number({ message: "입학 연도는 숫자로 입력해주세요." }).int("입학 연도는 정수로 입력해주세요.").min(2020, "입학 연도는 2020~2100 사이로 입력해주세요.").max(2100, "입학 연도는 2020~2100 사이로 입력해주세요."),
  fittingStartsAt: optionalDate,
  fittingEndsAt: optionalDate,
}).refine((d) => !d.fittingStartsAt || !d.fittingEndsAt || d.fittingStartsAt <= d.fittingEndsAt, { message: "측정 종료일이 시작일보다 빠릅니다." });

export const patternSchema = z.object({
  name: text("패턴 이름"),
  gender: z.nativeEnum(PatternGender, { message: "성별을 선택해주세요." }),
  season: z.nativeEnum(Season, { message: "계절을 선택해주세요." }),
  part: z.nativeEnum(GarmentPart, { message: "상의·하의를 선택해주세요." }),
});

// 패턴 폼의 수선 칸: "alt-<수선 종류 ID>" = OPTIONAL(선택) | REQUIRED(필수). 빈 값이면 그 패턴은 수선 불가.
export const patternAlterations = (fields: Record<string, string>) =>
  Object.entries(fields).filter(([k, v]) => k.startsWith("alt-") && (v === "OPTIONAL" || v === "REQUIRED")).map(([k, v]) => ({ alterationTypeId: k.slice(4), required: v === "REQUIRED" }));

export const alterationTypeSchema = z.object({ name: text("수선 이름") });

// 업로드 이미지 검사. SVG는 스크립트를 품을 수 있어 받지 않는다.
export const imageTypes = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export async function patternImage(file: File | undefined) {
  if (!file) return undefined;
  if (!imageTypes.includes(file.type)) throw new z.ZodError([{ code: "custom", path: ["image"], message: "이미지는 PNG, JPG, WEBP만 올릴 수 있습니다." }]);
  if (file.size > MAX_IMAGE_BYTES) throw new z.ZodError([{ code: "custom", path: ["image"], message: "이미지는 2MB 이하만 올릴 수 있습니다." }]);
  return { image: Buffer.from(await file.arrayBuffer()), imageType: file.type };
}

export const productSchema = z.object({
  name: text("품목 이름"),
  category: text("분류"),
  itemType: text("종류"),
  patternId: z.string().min(1, "패턴을 선택해주세요."),
});

export const skuSchema = z.object({
  size: text("사이즈", 20),
});

const schoolProductFields = z.object({
  nameTagRequired: z.enum(["yes", "no"]).transform((value) => value === "yes").optional(),
  price: z.coerce.number({ message: "가격은 숫자로 입력해주세요." }).int().min(0, "가격은 0원 이상이어야 합니다.").max(10_000_000, "가격은 10,000,000원까지 입력할 수 있습니다."),
  gender: z.nativeEnum(PatternGender, { message: "대상 성별을 선택해주세요." }),
  supportedQty: z.coerce.number({ message: "지원 수량은 숫자로 입력해주세요." }).int("지원 수량은 정수로 입력해주세요.").min(0, "지원 수량은 0 이상이어야 합니다.").max(10, "지원 수량은 10개까지 입력할 수 있습니다."),
});
export const schoolProductSchema = schoolProductFields.extend({
  productId: z.string().cuid("품목을 선택해주세요."),
  name: text("품목 이름").optional(), // 수정 모달에서만 온다. 품목 자체의 이름이라 이 품목을 쓰는 모든 학교에 반영된다.
});
export const newSchoolProductSchema = productSchema.merge(schoolProductFields);

// 수선·명찰 작업 상태 변경. note는 수선 내용(수선에만 쓴다).
export const workSchema = z.object({
  type: z.enum(["alteration", "nameTag"]),
  status: z.nativeEnum(WorkStatus, { message: "작업 상태를 확인해주세요." }),
  note: z.string().trim().max(200, "수선 내용은 200자까지 입력할 수 있습니다.").optional(),
});

// 스태프 품목 일괄 수정(품목 수정 모드): 줄 변경(사이즈·수량, 0이면 삭제)과 추가를 한 번에 저장
export const orderItemsBatchSchema = z.object({
  changes: z.array(z.object({ id: z.string().min(1), skuId: z.string().min(1, "사이즈를 선택해주세요."), quantity: z.number().int().min(0).max(20, "수량은 20개까지입니다.") })).max(50),
  adds: z.array(z.object({ skuId: z.string().min(1, "사이즈를 선택해주세요."), quantity: z.number().int().min(1).max(20, "수량은 20개까지입니다.") })).max(50),
}).refine((b) => b.changes.length + b.adds.length > 0, "바꾼 내용이 없습니다.");

export const orderItemAddSchema = z.object({ skuId: z.string().min(1, "사이즈를 선택해주세요."), quantity: z.coerce.number({ message: "수량은 숫자로 입력해주세요." }).int("수량은 정수로 입력해주세요.").min(1, "수량은 1개 이상이어야 합니다.").max(20, "수량은 20개까지입니다.") });

// 학부모 사이즈 교환(같은 품목, 수량 그대로)
export const customerExchangeSchema = z.object({ itemId: z.string().min(1, "품목을 확인해주세요."), skuId: z.string().min(1, "사이즈를 선택해주세요.") });
// 학부모 추가 구입: 품목·사이즈·수량 + 수선(필수 수선은 내용 필수)
export const customerAddSchema = orderItemAddSchema.extend({ alterations: z.array(z.object({ id: z.string().min(1), note: z.string().trim().max(100, "수선 내용은 100자까지 입력할 수 있습니다.") })).max(10).default([]) });

// 품목별 현장 결제 개수(0 ~ 지원분을 뺀 수량)
// 환불 기록: 돌려준 방법과 내용(어드민만)
export const staffPaymentSchema = z.object({ method: z.enum(PAYMENT_METHODS, { message: "결제 방법을 골라주세요." }), amount: z.number().int().positive() });
export const refundSchema = z.object({ method: z.enum(REFUND_METHODS, { message: "환불 방법을 골라주세요." }), note: z.string().trim().min(1, "환불 내용을 적어주세요.").max(200, "환불 내용은 200자까지 입력할 수 있습니다.") });

// 품목별 준비 완료(true) / 준비 취소(false)
// 품목 재고 확인: 매장에 있음 / 예약(없음 → 입고 대기). 입고되면 다시 재고 있음으로.
export const stockSchema = z.object({ stock: z.enum(["IN_STOCK", "RESERVED"], { message: "재고 상태를 확인해주세요." }) });
const deliveryAddress = z.string().trim().min(5, "택배 받을 주소를 도로명 주소와 동·호수까지 입력해주세요.").max(200, "주소는 200자까지 입력할 수 있습니다.");
// 학부모가 주문 현황 화면에서 택배 받을 주소를 입력한다
export const customerDeliveryAddressSchema = z.object({ deliveryAddress });
// 어드민 수령 방법 변경. 주소는 선택(없으면 학부모가 주문 현황 화면에서 입력한다).
export const fulfillmentSchema = z.object({
  fulfillment: z.enum(["PICKUP", "DELIVERY"], { message: "수령 방법을 확인해주세요." }),
  deliveryAddress: deliveryAddress.optional(),
});
