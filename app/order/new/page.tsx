import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { OrderCreateForm } from "@/components/order-create-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { remainingSupport, visibleTo } from "@/lib/orders";
import { sharedPurchaseTargets, supportPolicy } from "@/lib/support-policy";
import { estimateWaistCm } from "@/lib/estimated-waist";
import { recommendedSku } from "@/lib/size-chart";
import { byProduct, bySize } from "@/lib/presentation";

export const dynamic="force-dynamic";
// 패턴 사이즈표 중 이 품목에 실제로 있는 사이즈만 놓고 추천한다
const recommended=(product:{skus:{id:string;size:string}[];pattern:{sizes:Parameters<typeof recommendedSku>[1];waistSizeChart:string}},student:{heightCm:number|null;weightKg:number|null}, estimatedWaistCm: number | null)=>recommendedSku(product.skus,product.pattern.sizes,student.heightCm,student.weightKg,product.pattern.waistSizeChart,estimatedWaistCm)??undefined;
export default async function NewOrderPage({searchParams}:{searchParams:Promise<{studentId?:string}>}){const user=await getCurrentUser("customer");const {studentId}=await searchParams;if(!user||!studentId)redirect("/visit");const student=await prisma.student.findUnique({where:{id:studentId},include:{school:{include:{products:{include:{product:{include:{skus:true,pattern:{select:{season:true,waistSizeChart:true,sizes:{orderBy:{sortOrder:"asc"}},alterations:{select:{alterationTypeId:true,required:true,alterationType:{select:{name:true}}},orderBy:{alterationType:{name:"asc"}}}}}}},exchangesTo:{select:{toProductId:true}}}}}}}});if(!student||student.userId!==user.id)redirect("/visit");
// 진행 중 주문이 있으면 새로 고르지 않고 주문 현황으로(한 학생당 진행 중 주문 1건)
const active=await prisma.order.findFirst({where:{studentId:student.id,status:{notIn:["CANCELLED","RECEIVED"]}},select:{id:true}});if(active)redirect(`/order/${active.id}`);
// 입장 승인 전: 대기 화면. 5초마다 다시 그려서 승인되면 바로 사이즈 선택으로 바뀐다.
if(!student.admittedAt)return <MobileShell backHref="/visit" title={<Brand small/>}><AutoRefresh/><section className="px-7 py-12 text-center"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold text-gray-900 break-keep">{student.name} 학생,<br/>입장 승인을 기다리고 있어요.</h1><p className="mt-4 text-14 leading-relaxed text-gray-500 break-keep">등록이 완료됐어요. 매장 스태프가 확인하면 입장 안내와 함께 이 화면에서 사이즈를 고를 수 있어요.</p><p className="mt-8 text-12 text-gray-400">이 화면을 닫지 말고 기다려주세요.</p></section></MobileShell>;// 성별에 맞는 카드만 보여 준다. 교체 대상 품목은 카드로 안 보여도 사이즈 목록이 필요해서 같이 넘긴다.
const visible=student.school.products.filter(sp=>visibleTo(sp.gender,student.gender));const needed=new Set([...visible.map(sp=>sp.productId),...visible.flatMap(sp=>sp.exchangesTo.map(e=>e.toProductId))]);// 이전 주문(수령 완료 등)에서 이미 받은 지원 수량을 빼고 보여 준다
const policy = supportPolicy(student.school.products);
const purchaseTargets = sharedPurchaseTargets(student.school.products, new Set(visible.map((sp) => sp.productId)));
const left = await remainingSupport(prisma, student.id, policy);
const supportCard = new Map<string, string>();
for (const item of visible.toSorted((a, b) => b.supportedQty - a.supportedQty || a.productId.localeCompare(b.productId))) {
  const key = policy.keyFor(item.productId);
  if (!supportCard.has(key) && item.product.skus.length > 0) supportCard.set(key, item.productId);
}
const supported = (productId: string) => {
  const key = policy.keyFor(productId);
  if (policy.sharedKeys.has(key) && supportCard.get(key) !== productId) return 0;
  return left.get(key) ?? 0;
};
const estimatedWaistCm = estimateWaistCm(student);
const products=student.school.products.filter(sp=>needed.has(sp.productId)).toSorted((a,b)=>byProduct(a.product,b.product)).map(sp=>({id:sp.product.id,name:sp.product.name,season:sp.product.pattern.season,price:sp.price,nameTagRequired:sp.nameTagRequired,supported:supported(sp.productId),sharedSupport:policy.sharedKeys.has(policy.keyFor(sp.productId)),hidden:!visible.includes(sp) && !purchaseTargets.has(sp.productId),exchangeTo:sp.exchangesTo.map(e=>e.toProductId),skus:sp.product.skus.map(s=>({id:s.id,size:s.size})).sort((a,b)=>bySize(a.size,b.size)),recommended:recommended(sp.product,student,estimatedWaistCm),alterations:sp.product.pattern.alterations.map(a=>({id:a.alterationTypeId,name:a.alterationType.name,required:a.required}))}));return <MobileShell backHref="/visit" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold">{student.name} 학생의<br/>사이즈를 선택해주세요.</h1><p className="mt-2 text-14 text-gray-500">사이즈를 확정하면 주문서가 표시됩니다. 결제할 금액이 있으면 결제 줄에 서주세요.</p><OrderCreateForm key={student.id} studentId={student.id} guardianId={user.id} products={products} nameTagsEnabled={student.school.nameTagsEnabled} nameTagBundle={{ size: student.school.nameTagBundleSize, price: student.school.nameTagBundlePrice }}/></section></MobileShell>}
