import { OrderStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { ApiError } from "@/lib/admin-api";
import { allocateBackorders, readyToHand } from "@/lib/orders";
import { prisma } from "@/lib/prisma";

const schema=z.object({action:z.enum(["PREPARING","READY","RECEIVED","CANCELLED"]),receiverName:z.string().trim().min(2).max(30).optional()});
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){const user=await requireStaff();if(!user)return NextResponse.json({message:"권한이 없습니다."},{status:401});const body=schema.safeParse(await request.json().catch(()=>null));if(!body.success)return NextResponse.json({message:"처리 내용을 확인해주세요."},{status:400});const {id}=await params;const order=await prisma.order.findUnique({where:{id},include:{items:true}});if(!order)return NextResponse.json({message:"주문을 찾을 수 없습니다."},{status:404});const allowed:Record<string,string[]>={PREPARING:["ALLOCATED"],READY:["PREPARING","ALLOCATED"],RECEIVED:["READY","PARTIALLY_RECEIVED","APPROVED","ALLOCATED","PREPARING"],CANCELLED:["DRAFT","PENDING_APPROVAL","APPROVED"]};if(order.status==="APPROVED"&&body.data.action==="PREPARING")return NextResponse.json({message:"발주 대기 품목이 있어 준비를 시작할 수 없습니다. 입고되면 자동으로 배정됩니다."},{status:409});if(!allowed[body.data.action].includes(order.status))return NextResponse.json({message:"현재 상태에서는 처리할 수 없습니다."},{status:409});if(body.data.action==="READY"&&order.items.some(i=>i.alteration==="PENDING"||i.alteration==="IN_PROGRESS"||i.nameTag==="PENDING"||i.nameTag==="IN_PROGRESS"))return NextResponse.json({message:"수선 또는 명찰 작업을 먼저 완료해주세요."},{status:409});// 수령: 준비가 끝난 품목만 넘겨준다(나머지는 예약으로 남아 일부 수령). 넘겨줄 품목은 결제가 끝나야 한다.
const hand=order.items.filter(readyToHand);if(body.data.action==="RECEIVED"&&hand.length===0)return NextResponse.json({message:"넘겨줄 준비 완료 품목이 없습니다."},{status:409});if(body.data.action==="RECEIVED"&&hand.some(i=>i.paidQty<i.quantity-i.supportedQty))return NextResponse.json({message:"결제가 남은 품목이 있습니다. 결제를 먼저 처리해주세요."},{status:409});
const leftAfter=order.items.some(i=>!hand.includes(i)&&i.receivedQty<i.quantity);const nextStatus:OrderStatus=body.data.action==="RECEIVED"&&leftAfter?"PARTIALLY_RECEIVED":body.data.action;if(body.data.action==="RECEIVED"&&!body.data.receiverName)return NextResponse.json({message:"수령인 이름이 필요합니다."},{status:400});const changed=await prisma.$transaction(async tx=>{
    // 상태 조건부 변경: 같은 주문을 동시에 두 번 처리하면(예: 취소 두 번) 두 번째는 0건 → 409. 예약이 두 번 풀리는 것을 막는다.
    const {count}=await tx.order.updateMany({where:{id,status:{in:allowed[body.data.action] as OrderStatus[]}},data:{status:nextStatus,readyAt:body.data.action==="READY"?new Date():undefined,receivedAt:nextStatus==="RECEIVED"?new Date():undefined}});
    if(count===0)return false;
    if(body.data.action==="CANCELLED"){
      // 취소: 이미 배정된 품목의 예약을 풀고(RELEASED), 풀린 재고를 발주 대기 중인 다른 주문에 바로 배정한다.
      const items=await tx.orderItem.findMany({where:{orderId:id,allocation:{not:"RELEASED"}},select:{id:true,skuId:true,quantity:true,allocation:true}});
      for(const item of items){
        if(item.allocation==="ALLOCATED")await tx.$executeRaw`UPDATE "Inventory" SET "reserved" = "reserved" - ${item.quantity}, "version" = "version" + 1, "updatedAt" = NOW() WHERE "skuId" = ${item.skuId}`;
        await tx.orderItem.update({where:{id:item.id},data:{allocation:"RELEASED"}});
      }
      const released=[...new Set(items.filter(i=>i.allocation==="ALLOCATED").map(i=>i.skuId))];
      if(released.length>0)await allocateBackorders(tx,released,user.id);
    }
if(body.data.action==="READY")for(const item of order.items)await tx.orderItem.update({where:{id:item.id},data:{preparedQty:item.quantity}});if(body.data.action==="RECEIVED"){for(const item of hand){
      // 수령: 가져간 수량만큼 보유와 예약을 함께 줄인다(가용은 그대로). 일부 수령 뒤라면 남은 수량만.
      // 예약은 0 아래로 내리지 않는다 — 배정 표시만 있고 예약이 안 잡힌 옛 데이터(시드 주문) 때문. 정상 데이터에선 결과가 같다.
      const remaining=item.quantity-item.receivedQty;
      if(remaining>0&&item.allocation==="ALLOCATED"){
        const updated=await tx.$executeRaw`UPDATE "Inventory" SET "onHand" = "onHand" - ${remaining}, "reserved" = GREATEST("reserved" - ${remaining}, 0), "version" = "version" + 1, "updatedAt" = NOW() WHERE "skuId" = ${item.skuId} AND "onHand" >= ${remaining}`;
        if(updated!==1)throw new ApiError(409,"보유 재고가 수령 수량보다 적습니다. 재고를 확인해주세요.");
      }
      await tx.orderItem.update({where:{id:item.id},data:{receivedQty:item.quantity}});
    }await tx.receipt.create({data:{orderId:id,receiverName:body.data.receiverName!}});}await tx.auditLog.create({data:{userId:user.id,action:`ORDER_${nextStatus}`,entityType:"Order",entityId:id}});
    return true;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}).catch((error)=>{
    // P2034 = 동시 트랜잭션 충돌(직렬화 실패)
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2034")return false;
    if(error instanceof ApiError)return error;
    throw error;
  });
  if(changed instanceof ApiError)return NextResponse.json({message:changed.message},{status:changed.status});
  if(!changed)return NextResponse.json({message:"다른 처리와 겹쳤습니다. 새로고침 후 다시 시도해주세요."},{status:409});
  return NextResponse.json({ok:true});}
