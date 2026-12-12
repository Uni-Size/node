import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { OrderCreateForm } from "@/components/order-create-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { visibleTo } from "@/lib/orders";
import { recommendSize } from "@/lib/size-chart";

export const dynamic="force-dynamic";
// 패턴 사이즈표 중 이 품목에 실제로 있는 사이즈만 놓고 추천한다
function recommendedSku(product:{skus:{id:string;size:string}[];pattern:{sizes:Parameters<typeof recommendSize>[0]}},student:{heightCm:number|null;weightKg:number|null}){const have=new Set(product.skus.map(s=>s.size));const size=recommendSize(product.pattern.sizes.filter(s=>have.has(s.size)),student.heightCm,student.weightKg);return product.skus.find(s=>s.size===size)?.id;}
export default async function NewOrderPage({searchParams}:{searchParams:Promise<{studentId?:string}>}){const user=await getCurrentUser("customer");const {studentId}=await searchParams;if(!user||!studentId)redirect("/visit");const student=await prisma.student.findUnique({where:{id:studentId},include:{school:{include:{products:{include:{product:{include:{skus:true,pattern:{select:{sizes:{orderBy:{sortOrder:"asc"}},alterations:{select:{alterationTypeId:true,required:true,alterationType:{select:{name:true}}},orderBy:{alterationType:{name:"asc"}}}}}}},exchangesTo:{select:{toProductId:true}}}}}}}});if(!student||student.userId!==user.id)redirect("/visit");// 성별에 맞는 카드만 보여 준다. 교체 대상 품목은 카드로 안 보여도 사이즈 목록이 필요해서 같이 넘긴다.
const visible=student.school.products.filter(sp=>visibleTo(sp.gender,student.gender));const needed=new Set([...visible.map(sp=>sp.productId),...visible.flatMap(sp=>sp.exchangesTo.map(e=>e.toProductId))]);const products=student.school.products.filter(sp=>needed.has(sp.productId)).map(sp=>({id:sp.product.id,name:sp.product.name,price:sp.price,supported:sp.supportedQty,hidden:!visible.includes(sp),exchangeTo:sp.exchangesTo.map(e=>e.toProductId),skus:sp.product.skus.map(s=>({id:s.id,size:s.size})),recommended:recommendedSku(sp.product,student),alterations:sp.product.pattern.alterations.map(a=>({id:a.alterationTypeId,name:a.alterationType.name,required:a.required}))}));return <MobileShell backHref="/visit" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold">{student.name} 학생의<br/>사이즈를 선택해주세요.</h1><p className="mt-2 text-14 text-gray-500">스태프 승인 후 순서대로 준비됩니다.</p><OrderCreateForm studentId={student.id} products={products}/></section></MobileShell>}
