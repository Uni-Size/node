import { OrderStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { altered, paymentSummary, readyToHand, settled } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import { notifyOrderApprovalChanged } from "@/lib/order-approval-events";

const receiptChanged = new Error("Order items changed before receipt");

const schema=z.object({action:z.enum(["PREPARING","READY","RECEIVED","CANCELLED"]),receiverName:z.string().trim().min(2).max(30).optional()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const user=await requireStaff();if(!user)return NextResponse.json({message:"권한이 없습니다."},{status:401});const body=schema.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({message:"처리 내용을 확인해주세요."},{status:400});const {id}=await params;const order=await prisma.order.findUnique({where:{id},include:{items:true,payments:true}});if(!order)return NextResponse.json({message:"주문을 찾을 수 없습니다."},{status:404});const allowed:Record<string,string[]>={PREPARING:["APPROVED"],READY:["PREPARING","APPROVED"],RECEIVED:["READY","PARTIALLY_RECEIVED","APPROVED","PREPARING"],CANCELLED:["DRAFT","PENDING_APPROVAL","APPROVED"]};if(!allowed[body.data.action].includes(order.status))return NextResponse.json({message:"현재 상태에서는 처리할 수 없습니다."},{status:409});// 수선이 들어간 품목이 있으면 취소(환불) 불가. 예약(입고 대기) 품목이 있으면 전체 준비 완료 불가.
if(body.data.action==="CANCELLED"&&order.items.some(altered))return NextResponse.json({message:"수선이 들어간 품목이 있어 취소(환불)할 수 없습니다."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.stock==="RESERVED"))return NextResponse.json({message:"예약(입고 대기) 품목이 있습니다. 입고된 뒤 준비해주세요."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.alteration==="PENDING"||i.alteration==="IN_PROGRESS"||i.nameTag==="PENDING"||i.nameTag==="IN_PROGRESS"))return NextResponse.json({message:"수선 또는 명찰 작업을 먼저 완료해주세요."},{status:409});// 수령: 준비가 끝난 품목만 넘겨준다(나머지는 예약으로 남아 일부 수령). 주문 결제가 끝나야 한다(결제 카운터 먼저).
const hand=order.items.filter(readyToHand);if(body.data.action==="RECEIVED"&&hand.length===0)return NextResponse.json({message:"넘겨줄 준비 완료 품목이 없습니다."},{status:409});if(body.data.action==="RECEIVED"&&!settled(paymentSummary(order).state))return NextResponse.json({message:"학부모가 결제 완료를 확인한 뒤 수령할 수 있습니다."},{status:409});
const leftAfter=order.items.some(i=>!hand.includes(i)&&i.receivedQty<i.quantity);const nextStatus:OrderStatus=body.data.action==="RECEIVED"&&leftAfter?"PARTIALLY_RECEIVED":body.data.action;if(body.data.action==="RECEIVED"&&!body.data.receiverName)return NextResponse.json({message:"수령인 이름이 필요합니다."},{status:400});const changed=await prisma.$transaction(async tx=>{
    // 상태 조건부 변경: 같은 주문을 동시에 두 번 처리하면(예: 수령 두 번) 두 번째는 0건 → 409.
    const {count}=await tx.order.updateMany({where:{id,status:{in:allowed[body.data.action] as OrderStatus[]}},data:{status:nextStatus,readyAt:body.data.action==="READY"?new Date():undefined,receivedAt:nextStatus==="RECEIVED"?new Date():undefined}});
    if(count===0)return false;
    // 취소는 상태만 바꾼다. 예약 수량은 승인된 주문에서 세므로 따로 풀 것이 없다.
if(body.data.action==="READY")for(const item of order.items)await tx.orderItem.update({where:{id:item.id},data:{preparedQty:item.quantity,stock:"IN_STOCK"}});if(body.data.action==="RECEIVED"){
      // 수령 = 출고. 준비 완료 품목만 넘기고, 남은 품목은 예약으로 남는다(일부 수령).
      for (const item of hand) {
        const { count } = await tx.orderItem.updateMany({
          where: { id: item.id, quantity: item.quantity, preparedQty: item.preparedQty, receivedQty: item.receivedQty },
          data: { receivedQty: item.quantity },
        });
        if (!count) throw receiptChanged;
      }
      await tx.receipt.create({data:{orderId:id,receiverName:body.data.receiverName!}});}await tx.auditLog.create({data:{userId:user.id,action:`ORDER_${nextStatus}`,entityType:"Order",entityId:id}});
    return true;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch((error)=>{
    // P2034 = 동시 트랜잭션 충돌(직렬화 실패)
    if(error === receiptChanged || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) return false;
    throw error;
  });
  if(!changed)return NextResponse.json({message:"다른 처리와 겹쳤습니다. 새로고침 후 다시 시도해주세요."},{status:409});
  if (nextStatus === "CANCELLED") notifyOrderApprovalChanged(id);
  return NextResponse.json({ok:true});}
