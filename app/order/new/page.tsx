import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { OrderCreateForm } from "@/components/order-create-form";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { remainingSupport, visibleTo } from "@/lib/orders";

export const dynamic="force-dynamic";
export default async function NewOrderPage({searchParams}:{searchParams:Promise<{studentId?:string}>}){const user=await getCurrentUser("customer");const {studentId}=await searchParams;if(!user||!studentId)redirect("/visit");const student=await prisma.student.findUnique({where:{id:studentId},include:{school:{include:{products:{include:{product:{include:{skus:true,pattern:{select:{alterations:{select:{alterationTypeId:true,required:true,alterationType:{select:{name:true}}},orderBy:{alterationType:{name:"asc"}}}}}}},exchangesTo:{select:{toProductId:true}}}}}}}});if(!student||student.userId!==user.id)redirect("/visit");// 성별에 맞는 카드만 보여 준다. 교체 대상 품목은 카드로 안 보여도 사이즈 목록이 필요해서 같이 넘긴다.
const visible=student.school.products.filter(sp=>visibleTo(sp.gender,student.gender));const needed=new Set([...visible.map(sp=>sp.productId),...visible.flatMap(sp=>sp.exchangesTo.map(e=>e.toProductId))]);// 다시 주문하면(추가 구입) 이미 받은 지원 수량을 빼고 보여 준다
const left=await remainingSupport(prisma,student.id,new Map(student.school.products.map(sp=>[sp.productId,sp.supportedQty])));const products=student.school.products.filter(sp=>needed.has(sp.productId)).map(sp=>({id:sp.product.id,name:sp.product.name,price:sp.price,supported:left.get(sp.productId)??0,hidden:!visible.includes(sp),exchangeTo:sp.exchangesTo.map(e=>e.toProductId),skus:sp.product.skus.map(s=>({id:s.id,size:s.size})),alterations:sp.product.pattern.alterations.map(a=>({id:a.alterationTypeId,name:a.alterationType.name,required:a.required}))}));return <MobileShell backHref="/visit" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold">{student.name} 학생의<br/>사이즈를 선택해주세요.</h1><p className="mt-2 text-14 text-gray-500">스태프 승인 후 순서대로 준비됩니다.</p><OrderCreateForm studentId={student.id} products={products}/></section></MobileShell>}
