import { OrderStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const schema=z.object({action:z.enum(["PREPARING","READY","RECEIVED","CANCELLED"]),receiverName:z.string().trim().min(2).max(30).optional()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const user=await requireStaff();if(!user)return NextResponse.json({message:"권한이 없습니다."},{status:401});const body=schema.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({message:"처리 내용을 확인해주세요."},{status:400});const {id}=await params;const order=await prisma.order.findUnique({where:{id},include:{items:true}});if(!order)return NextResponse.json({message:"주문을 찾을 수 없습니다."},{status:404});const allowed:Record<string,string[]>={PREPARING:["APPROVED"],READY:["PREPARING","APPROVED"],RECEIVED:["READY","PARTIALLY_RECEIVED"],CANCELLED:["DRAFT","PENDING_APPROVAL","APPROVED"]};if(!allowed[body.data.action].includes(order.status))return NextResponse.json({message:"현재 상태에서는 처리할 수 없습니다."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.alteration==="PENDING"||i.alteration==="IN_PROGRESS"||i.nameTag==="PENDING"||i.nameTag==="IN_PROGRESS"))return NextResponse.json({message:"수선 또는 명찰 작업을 먼저 완료해주세요."},{status:409});if(body.data.action==="RECEIVED"&&!body.data.receiverName)return NextResponse.json({message:"수령인 이름이 필요합니다."},{status:400});const changed=await prisma.$transaction(async tx=>{
    // 상태 조건부 변경: 같은 주문을 동시에 두 번 처리하면(예: 취소 두 번) 두 번째는 0건 → 409. 예약이 두 번 풀리는 것을 막는다.
    const {count}=await tx.order.updateMany({where:{id,status:{in:allowed[body.data.action] as OrderStatus[]}},data:{status:body.data.action,readyAt:body.data.action==="READY"?new Date():undefined,receivedAt:body.data.action==="RECEIVED"?new Date():undefined}});
    if(count===0)return false;
    // 취소는 상태만 바꾼다. 예약 수량은 승인된 주문에서 세므로 따로 풀 것이 없다.
if(body.data.action==="READY")for(const item of order.items)await tx.orderItem.update({where:{id:item.id},data:{preparedQty:item.quantity}});if(body.data.action==="RECEIVED"){
      // 수령 = 출고. 받아간 수량을 기록하면 예약 현황에서 예약 → 출고로 넘어간다.
      for(const item of order.items)await tx.orderItem.update({where:{id:item.id},data:{receivedQty:item.quantity}});
      await tx.receipt.create({data:{orderId:id,receiverName:body.data.receiverName!}});}await tx.auditLog.create({data:{userId:user.id,action:`ORDER_${body.data.action}`,entityType:"Order",entityId:id}});
    return true;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch((error)=>{
    // P2034 = 동시 트랜잭션 충돌(직렬화 실패)
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2034")return false;
    throw error;
  });
  if(!changed)return NextResponse.json({message:"다른 처리와 겹쳤습니다. 새로고침 후 다시 시도해주세요."},{status:409});
  return NextResponse.json({ok:true});}
