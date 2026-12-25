import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { initialStock, remainingSupport, splitSupported, visibleTo } from "@/lib/orders";
import { MAX_NAME_TAG_BUNDLES } from "@/lib/name-tags";
import { alterationNote, badAlterationNote } from "@/lib/alteration";
import { sharedPurchaseTargets, supportPolicy, type SupportPolicy } from "@/lib/support-policy";

const schema = z.object({
  idempotencyKey: z.string().uuid(), studentId: z.string().cuid(),
  nameTagBundleQty: z.number().int().min(0).max(MAX_NAME_TAG_BUNDLES).default(0),
  nameTagAttachments: z.array(z.object({ skuId: z.string().cuid(), quantity: z.number().int().min(1).max(20) })).default([]),
  items: z.array(z.object({ skuId: z.string().cuid(), quantity: z.number().int().min(1).max(20), exchangedFromProductId: z.string().cuid().optional(), alterations: z.array(z.object({ id: z.string().cuid(), note: z.string().trim().max(100) })).max(10).optional() })).min(1),
});
// 수령 방법은 학생이 고르지 않는다: 주문은 모두 매장 수령으로 들어가고, 택배는 어드민이 품목별로 바꾼다(주소도 그때 받는다).
const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });
const DONE = ["CANCELLED", "RECEIVED"] as const;
const ACTIVE = "ACTIVE_ORDER_EXISTS";

export async function POST(request:Request){
  const body=await request.json().catch(()=>null);
  // asStaff: 어드민이 학생 대신 구입을 입력한다(스태프 로그인 필요). 본인 학생 확인·입장 승인 확인을 건너뛰고, 승인 전이면 주문과 함께 승인한다.
  const staff=body?.asStaff===true?await requireStaff():null; if(body?.asStaff===true&&!staff)return fail("권한이 없습니다.",401);
  const user=staff??await getCurrentUser("customer"); if(!user)return fail("다시 학생 확인을 진행해주세요.",401);
  const parsed=schema.safeParse(body); if(!parsed.success)return fail("주문 품목을 확인해주세요.");
  const student=await prisma.student.findUnique({where:{id:parsed.data.studentId},include:{school:{select:{name:true,nameTagsEnabled:true,nameTagBundleSize:true,nameTagBundlePrice:true}}}}); if(!student||(!staff&&student.userId!==user.id))return fail("학생 정보에 접근할 수 없습니다.",403);
  if(!student.admittedAt&&!staff)return fail("스태프 입장 승인 후 주문할 수 있습니다.",409);

  const skuIds=parsed.data.items.map(i=>i.skuId);
  const schoolProducts=await prisma.schoolProduct.findMany({where:{schoolId:student.schoolId},include:{product:{select:{itemType:true,skus:{where:{id:{in:skuIds}},select:{id:true}},pattern:{select:{season:true,alterations:{select:{alterationTypeId:true,required:true,alterationType:{select:{name:true}}},orderBy:{alterationType:{name:"asc"}}}}}}},exchangesTo:{select:{toProductId:true}}}});
  const spById=new Map(schoolProducts.map(sp=>[sp.productId,sp]));
  const spBySku=new Map(schoolProducts.flatMap(sp=>sp.product.skus.map(sku=>[sku.id,sp] as const)));
  if(skuIds.some(id=>!spBySku.has(id)))return fail("판매할 수 없는 품목이 포함되어 있습니다.");
  const { nameTagBundleQty, nameTagAttachments } = parsed.data;
  const { nameTagsEnabled, nameTagBundleSize, nameTagBundlePrice } = student.school;
  if (!nameTagsEnabled && (nameTagBundleQty > 0 || nameTagAttachments.length > 0)) {
    return fail("이 학교에서는 명찰 주문을 받지 않습니다.");
  }
  if (nameTagBundleQty > 0 && nameTagBundleSize === 0) return fail("이 학교는 매장 명찰 공동구매를 운영하지 않습니다.");
  const attachmentBySku = new Map(nameTagAttachments.map(({ skuId, quantity }) => [skuId, quantity]));
  const quantityBySku = new Map<string, number>();
  for (const item of parsed.data.items) {
    quantityBySku.set(item.skuId, (quantityBySku.get(item.skuId) ?? 0) + item.quantity);
  }
  if (attachmentBySku.size !== nameTagAttachments.length || nameTagAttachments.some(({ skuId, quantity }) => {
    const product = spBySku.get(skuId);
    return !product?.nameTagRequired || quantity > (quantityBySku.get(skuId) ?? 0);
  })) return fail("명찰 부착 가능 품목과 신청 수량을 확인해주세요.");

  const visibleIds = new Set(schoolProducts.filter((sp) => visibleTo(sp.gender, student.gender)).map((sp) => sp.productId));
  const purchaseTargets = sharedPurchaseTargets(schoolProducts, visibleIds);
  if (parsed.data.items.some((item) => {
    if (item.exchangedFromProductId) return !visibleIds.has(item.exchangedFromProductId);
    const id = spBySku.get(item.skuId)!.productId;
    return !visibleIds.has(id) && !purchaseTargets.has(id);
  })) return fail("판매할 수 없는 품목이 포함되어 있습니다.");
  // 교체 수령은 학교에서 허용한 조합(지원 품목 → 같은 부위 품목)만 받는다
  for(const i of parsed.data.items){
    if(!i.exchangedFromProductId)continue;
    const from=spById.get(i.exchangedFromProductId);
    if(!from||!from.exchangesTo.some(e=>e.toProductId===spBySku.get(i.skuId)!.productId))return fail("바꿔 받을 수 없는 품목입니다.");
  }
  // 학생이 고른 수선은 받는 품목 패턴의 '선택' 수선만 받는다
  const patternAlts=(skuId:string)=>spBySku.get(skuId)!.product.pattern.alterations;
  // 수선 내용은 손님이 적는다. 패턴에 없는 수선은 거절, 필수 수선은 내용이 꼭 있어야 하고, 체크한 선택 수선도 내용을 적어야 한다.
  if(parsed.data.items.some(i=>i.alterations?.some(c=>!patternAlts(i.skuId).some(a=>a.alterationTypeId===c.id))))return fail("선택할 수 없는 수선이 포함되어 있습니다.");
  // 바지 기장은 총 길이를 인치 숫자로 받는다.
  const altName=(skuId:string,id:string)=>patternAlts(skuId).find(a=>a.alterationTypeId===id)!.alterationType.name;
  if(parsed.data.items.some(i=>i.alterations?.some(c=>badAlterationNote(altName(i.skuId,c.id),c.note))||patternAlts(i.skuId).some(a=>a.required&&!i.alterations?.some(c=>c.id===a.alterationTypeId))))return fail("수선 내용을 적어주세요. 바지 기장은 총 길이를 인치(inch) 숫자로 적어주세요.");
  // 손님이 적은 수선이 있으면 수선 대기로 넣고, 수선 내용은 "바지 기장: 총 길이 38inch, 소매 길이: 1cm 줄임" 꼴로 남긴다.
  const alterationOf=(skuId:string,chosen:Map<string,string>)=>{const notes=patternAlts(skuId).filter(a=>chosen.has(a.alterationTypeId)).map(a=>alterationNote(a.alterationType.name,chosen.get(a.alterationTypeId)!));return notes.length?{alteration:"PENDING" as const,alterationNote:notes.join(", ")}:{};};
  // 지원 수량은 원래 지원 품목 기준으로 나눈다(교체했으면 교체 전 품목의 지원 수량을 쓴다).
  // 남은 지원 수량은 이전 주문을 읽어야 해서 아래 트랜잭션 안에서 계산한다.
  const build=(support:Map<string,number>, policy:SupportPolicy)=>{const split=splitSupported(parsed.data.items.map(i=>({...i,productId:policy.keyFor(i.exchangedFromProductId??spBySku.get(i.skuId)!.productId)})),support);
  // 같은 사이즈가 두 줄이면(예: 치마→바지 교체 + 바지 추가 구입) 한 줄로 합친다(OrderItem 유니크 키)
  const merged=new Map<string,{skuId:string;quantity:number;supportedQty:number;exchangedFromProductId:string|null;unitPrice:number;chosen:Map<string,string>}>();
  for(const i of split){
    const key=i.skuId; const m=merged.get(key);
    if(m){m.quantity+=i.quantity;m.supportedQty+=i.supportedQty;m.exchangedFromProductId??=i.exchangedFromProductId??null;i.alterations?.forEach(c=>{if(!m.chosen.has(c.id))m.chosen.set(c.id,c.note);});}
    else merged.set(key,{skuId:i.skuId,quantity:i.quantity,supportedQty:i.supportedQty,exchangedFromProductId:i.exchangedFromProductId??null,unitPrice:spBySku.get(i.skuId)!.price,chosen:new Map(i.alterations?.map(c=>[c.id,c.note]))});
  }
  return merged;};
  const orderNumber=`UN-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;
  const {idempotencyKey}=parsed.data;
  // 같은 키로 재시도하면(응답 유실 등) 새로 만들지 않고 기존 주문을 돌려준다
  const existing=await prisma.order.findUnique({where:{idempotencyKey}}); if(existing){if(existing.studentId!==student.id)return fail("학생 정보에 접근할 수 없습니다.",403);return NextResponse.json({id:existing.id,orderNumber:existing.orderNumber},{status:200});}
  // 한 학생당 진행 중 주문은 1건(취소·수령 완료 후에는 새 주문 가능). Serializable이라 두 탭에서 동시에 내도 하나만 들어간다.
  let order; try{order=await prisma.$transaction(async tx=>{if(await tx.order.findFirst({where:{studentId:student.id,status:{notIn:[...DONE]}},select:{id:true}}))throw new Error(ACTIVE);const policy=supportPolicy(schoolProducts);const merged=build(await remainingSupport(tx,student.id,policy),policy);const created=await tx.order.create({data:{orderNumber,idempotencyKey,studentId:student.id,status:"APPROVED",approvedAt:new Date(),nameTagBundleQty,
    ...(nameTagBundleQty > 0 && { nameTagBundleSize, nameTagBundlePrice }),
    items:{create:[...merged.values()].map(({chosen,...m})=>{
      const nameTagAttachmentQty = attachmentBySku.get(m.skuId) ?? 0;
      return {...m,...alterationOf(m.skuId,chosen),stock:initialStock(spBySku.get(m.skuId)!.product.pattern.season,student.school.name,spBySku.get(m.skuId)!.product.itemType),nameTagRequired:nameTagsEnabled && !!spBySku.get(m.skuId)?.nameTagRequired,...(nameTagAttachmentQty > 0 && {nameTagAttachmentQty,nameTag:"PENDING" as const})};
    })}}});if(staff&&!student.admittedAt)await tx.student.updateMany({where:{id:student.id,admittedAt:null},data:{admittedAt:new Date()}});await tx.auditLog.create({data:{userId:user.id,action:"ORDER_SUBMITTED",entityType:"Order",entityId:created.id,...(staff&&{metadata:{byStaff:true}})}});return created;},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
  catch(e){
    if(e instanceof Error&&e.message===ACTIVE)return fail("이미 진행 중인 주문이 있습니다. 주문 현황에서 확인해주세요. 사이즈 변경은 매장 스태프에게 요청해주세요.",409);
    // 같은 키 동시 재시도(P2002) 또는 직렬화 충돌(P2034): 먼저 들어간 주문이 이 요청의 것이면 그대로 돌려준다
    const code=(e as {code?:string}).code; if(code!=="P2002"&&code!=="P2034")throw e;
    const dup=await prisma.order.findUnique({where:{idempotencyKey}}); if(dup&&dup.studentId===student.id)order=dup; else if(code==="P2034")return fail("이미 진행 중인 주문이 있습니다. 주문 현황에서 확인해주세요.",409); else throw e;
  }
  return NextResponse.json({id:order.id,orderNumber:order.orderNumber},{status:201});
}
