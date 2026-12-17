import { OrderStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { altered, paymentSummary, readyToHand, settled } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import { notifyOrderApprovalChanged } from "@/lib/order-approval-events";

const receiptChanged = new Error("Order items changed before receipt");

const schema=z.object({action:z.enum(["PREPARING","READY","RECEIVED","CANCELLED"]),itemIds:z.array(z.string().min(1)).min(1).max(100).optional()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const user=await requireStaff();if(!user)return NextResponse.json({message:"권한이 없습니다."},{status:401});const body=schema.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({message:"처리 내용을 확인해주세요."},{status:400});const {id}=await params;const order=await prisma.order.findUnique({where:{id},include:{items:true,payments:true}});if(!order)return NextResponse.json({message:"주문을 찾을 수 없습니다."},{status:404});const allowed:Record<string,string[]>={PREPARING:["APPROVED"],READY:["PREPARING","APPROVED"],RECEIVED:["READY","PARTIALLY_RECEIVED","APPROVED","PREPARING"],CANCELLED:["DRAFT","PENDING_APPROVAL","APPROVED"]};if(!allowed[body.data.action].includes(order.status))return NextResponse.json({message:"현재 상태에서는 처리할 수 없습니다."},{status:409});// 수선이 들어간 품목이 있으면 취소(환불) 불가. 예약(입고 대기) 품목이 있으면 전체 준비 완료 불가.
if(body.data.action==="CANCELLED"&&order.items.some(altered))return NextResponse.json({message:"수선이 들어간 품목이 있어 취소(환불)할 수 없습니다."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.stock==="UNCHECKED"))return NextResponse.json({message:"재고 확인 전 품목이 있습니다. 재고 확인 탭에서 먼저 골라주세요."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.stock==="RESERVED"))return NextResponse.json({message:"예약 품목이 있습니다. 입고된 뒤 준비해주세요."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.alteration==="PENDING"||i.alteration==="IN_PROGRESS"||i.nameTag==="PENDING"||i.nameTag==="IN_PROGRESS"))return NextResponse.json({message:"수선 또는 명찰 작업을 먼저 완료해주세요."},{status:409});// 수령: 준비가 끝난 품목만 넘겨준다(나머지는 예약으로 남아 일부 수령). 주문 결제가 끝나야 한다(결제 카운터 먼저).
// 수령은 품목 단위: 고른 품목(itemIds)만 넘긴다. 하나라도 넘겨줄 수 없는 상태면(준비 안 됨·이미 수령) 전부 거절.
const picked=new Set(body.data.itemIds??[]);const hand=order.items.filter(i=>picked.has(i.id)&&readyToHand(i));if(body.data.action==="RECEIVED"&&(picked.size===0||hand.length!==picked.size))return NextResponse.json({message:"넘겨줄 수 없는 품목이 있습니다. 새로고침 후 다시 확인해주세요."},{status:409});if(body.data.action==="RECEIVED"&&!settled(paymentSummary(order).state))return NextResponse.json({message:"결제 완료 후 수령할 수 있습니다. 결제 탭에서 결제 완료 처리를 해주세요."},{status:409});
const leftAfter=order.items.some(i=>!hand.includes(i)&&i.receivedQty<i.quantity);const nextStatus:OrderStatus=body.data.action==="RECEIVED"&&leftAfter?"PARTIALLY_RECEIVED":body.data.action;// 어드민 수령은 수령인 이름을 받지 않고 "어드민 처리"로 남긴다(처리한 스태프는 감사 로그 userId)
const receiverName="어드민 처리";const changed=await prisma.$transaction(async tx=>{
    // 상태 조건부 변경: 같은 주문을 동시에 두 번 처리하면(예: 수령 두 번) 두 번째는 0건 → 409.
    const {count}=await tx.order.updateMany({where:{id,status:{in:allowed[body.data.action] as OrderStatus[]}},data:{status:nextStatus,readyAt:body.data.action==="READY"?new Date():undefined,receivedAt:nextStatus==="RECEIVED"?new Date():undefined}});
    if(count===0)return false;
    // 취소는 상태만 바꾼다. 예약 수량은 승인된 주문에서 세므로 따로 풀 것이 없다.
if(body.data.action==="READY")for(const item of order.items)await tx.orderItem.update({where:{id:item.id},data:{preparedQty:item.quantity,stock:"IN_STOCK"}});if(body.data.action==="RECEIVED"){
      // 수령 = 출고. 준비 완료 품목만 넘기고, 남은 품목은 예약으로 남는다(일부 수령).
      for (const item of hand) {
        const { count } = await tx.orderItem.updateMany({
          where: { id: item.id, quantity: item.quantity, receivedQty: item.receivedQty, stock: item.stock, alteration: item.alteration, nameTag: item.nameTag },
          data: { receivedQty: item.quantity },
        });
        if (!count) throw receiptChanged;
      }
      await tx.receipt.create({data:{orderId:id,receiverName}});}// 수령 기록(Receipt)에는 품목 칸이 없어 감사 로그에 품목·수령인을 남긴다(주문 상세가 품목별 수령인을 여기서 읽는다)
await tx.auditLog.create({data:{userId:user.id,action:`ORDER_${nextStatus}`,entityType:"Order",entityId:id,...(body.data.action==="RECEIVED"&&{metadata:{itemIds:hand.map(i=>i.id),receiverName}})}});
    return true;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch((error)=>{
    // P2034 = 동시 트랜잭션 충돌(직렬화 실패)
    if(error === receiptChanged || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")) return false;
    throw error;
  });
  if(!changed)return NextResponse.json({message:"다른 처리와 겹쳤습니다. 새로고침 후 다시 시도해주세요."},{status:409});
  if (nextStatus === "CANCELLED") notifyOrderApprovalChanged(id);
  return NextResponse.json({ok:true});}
