import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { OrderCreateForm } from "@/components/order-create-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadOrderStudent, orderProducts } from "@/lib/order-catalog";

export const dynamic="force-dynamic";
export default async function NewOrderPage({searchParams}:{searchParams:Promise<{studentId?:string}>}){const user=await getCurrentUser("customer");const {studentId}=await searchParams;if(!user||!studentId)redirect("/visit");const student=await loadOrderStudent(studentId);if(!student||student.userId!==user.id)redirect("/visit");
// 진행 중 주문이 있으면 새로 고르지 않고 주문 현황으로(한 학생당 진행 중 주문 1건)
const active=await prisma.order.findFirst({where:{studentId:student.id,status:{notIn:["CANCELLED","RECEIVED"]}},select:{id:true}});if(active)redirect(`/order/${active.id}`);
// 입장 승인 전: 대기 화면. 5초마다 다시 그려서 승인되면 바로 사이즈 선택으로 바뀐다.
if(!student.admittedAt)return <MobileShell backHref="/visit" title={<Brand small/>}><AutoRefresh/><section className="px-7 py-12 text-center"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold text-gray-900 break-keep">{student.name} 학생,<br/>입장 승인을 기다리고 있어요.</h1><p className="mt-4 text-14 leading-relaxed text-gray-500 break-keep">등록이 완료됐어요. 매장 스태프가 확인하면 입장 안내와 함께 이 화면에서 사이즈를 고를 수 있어요.</p><p className="mt-8 text-12 text-gray-400">이 화면을 닫지 말고 기다려주세요.</p></section></MobileShell>;
const products=await orderProducts(student);return <MobileShell backHref="/visit" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">{student.school.name}</p><h1 className="mt-3 text-24 font-bold">{student.name} 학생의<br/>사이즈를 선택해주세요.</h1><p className="mt-2 text-14 text-gray-500">사이즈를 고른 뒤 사이즈 확정을 눌러주세요.</p><OrderCreateForm key={student.id} studentId={student.id} guardianId={user.id} products={products} nameTagsEnabled={student.school.nameTagsEnabled} nameTagBundle={{ size: student.school.nameTagBundleSize, price: student.school.nameTagBundlePrice }}/></section></MobileShell>}
