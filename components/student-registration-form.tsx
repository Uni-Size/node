"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { ModalActions, ModalDialog, openModal } from "@/components/ui/ModalDialog";
import { Input } from "@/components/ui/Input";
import { studentPhoneNotice } from "@/lib/privacy";

type School = { id:string;name:string;year:number;open:boolean;period:string };

// staff: 어드민 직접 등록. 입학 학교 말고는 모두 선택이다(보호자 번호도 선택, 알면 미리 채움).
// 동의 기록이 없는 보호자에게 동의를 받았으면 체크한다(체크하면 확인 문자가 간다). 등록 후 어드민 구입 입력으로 간다.
type Staff = { guardianPhone?: string; guardianConsented: boolean };
export function StudentRegistrationForm({ schools, devDefaults: d, staff }: { schools: School[]; devDefaults?: { name:string;gender:string;schoolId?:string;heightCm:number;weightKg:number }; staff?: Staff }) {
  // 3월 입학: 1~2월이면 올해, 3월부터는 내년 입학. 중1 신입생은 입학 연도 기준 만 13세가 되는 해 출생.
  const now=new Date(); const admissionYear=now.getFullYear()+(now.getMonth()<2?0:1);
  const router=useRouter(); const [error,setError]=useState(""); const [loading,setLoading]=useState(false);
  // 측정 기간이 아닌 학교를 고르면 안내 모달을 띄우고 선택을 되돌린다
  const dialog=useRef<HTMLDialogElement>(null); const [closed,setClosed]=useState<School|null>(null);
  function pickSchool(e:React.ChangeEvent<HTMLSelectElement>){const s=schools.find(x=>x.id===e.target.value);if(s&&!s.open){e.target.value="";setClosed(s);openModal(dialog.current);}}
  async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();setLoading(true);setError("");const body=Object.fromEntries(new FormData(e.currentTarget).entries());let j:{studentId:string};try{j=await postJson("/api/students",body);}catch(err){setLoading(false);return setError((err as Error).message);}router.push(staff?`/admin/students/${j.studentId}/order`:`/order/new?studentId=${j.studentId}`);}
  return <><form onSubmit={submit} className="mt-7 flex flex-col gap-4">{staff&&<><Input name="guardianPhone" label="보호자 휴대폰" type="tel" inputMode="numeric" autoComplete="off" placeholder="010-0000-0000" defaultValue={staff.guardianPhone} readOnly={!!staff.guardianPhone} fullWidth/>{!staff.guardianConsented&&<label className="-mt-2 flex items-start gap-2 text-12 text-gray-600"><input type="checkbox" name="guardianConsent" className="mt-0.5 size-4 shrink-0"/><span>보호자(법정대리인)에게 개인정보 수집·이용 동의를 받았습니다. 체크하고 등록하면 보호자 휴대폰으로 동의 확인 문자가 갑니다.</span></label>}</>}<Input name="name" label="학생 이름" defaultValue={d?.name} required={!staff} fullWidth/><Input name="birthDate" label="생년월일" type="date" defaultValue={`${admissionYear-13}-01-01`} required={!staff} fullWidth/><label className="text-15 text-gray-700">성별<select name="gender" defaultValue={d?.gender} required={!staff} className="mt-2 w-full h-12.5 px-4 border border-gray-200 rounded-lg"><option value="">선택</option><option>남</option><option>여</option><option>기타</option></select></label><label className="text-15 text-gray-700">입학 학교<select name="schoolId" defaultValue={d?.schoolId} onChange={pickSchool} required className="mt-2 w-full h-12.5 px-4 border border-gray-200 rounded-lg"><option value="">선택</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name} ({s.year})</option>)}</select></label><div className="grid grid-cols-2 gap-3"><Input name="admissionYear" label="입학 연도" type="number" defaultValue={admissionYear} required={!staff} fullWidth/><Input name="admissionGrade" label="입학 학년" type="number" defaultValue={1} min={1} max={3} required={!staff} fullWidth/></div><Input name="phone" label="학생 휴대폰 (선택)" type="tel" inputMode="numeric" autoComplete="off" placeholder="010-0000-0000" fullWidth/><label className="-mt-2 flex items-start gap-2 text-12 text-gray-600"><input type="checkbox" name="phoneConsent" className="mt-0.5 size-4 shrink-0"/><span>[선택] 학생 휴대폰 번호 수집·이용 동의 — 목적: {studentPhoneNotice.purpose} / 보유: {studentPhoneNotice.retention}. {studentPhoneNotice.refusal} 번호를 입력할 때만 필요합니다.</span></label><Input name="previousSchool" label="출신 학교" fullWidth/><div className="grid grid-cols-2 gap-3"><Input name="heightCm" label="키(cm)" type="number" min={80} max={220} defaultValue={d?.heightCm} required={!staff} fullWidth/><Input name="weightKg" label="몸무게(kg)" type="number" min={15} max={200} defaultValue={d?.weightKg} required={!staff} fullWidth/></div>{error&&<ErrorMessage>{error}</ErrorMessage>}<Button type="submit" size="large" disabled={loading}>{loading?"저장 중...":staff?"등록하고 구입 입력":"등록하고 입장 대기"}</Button></form>
    <ModalDialog dialogRef={dialog} title="지금은 측정 기간이 아니에요" onClose={()=>setClosed(null)}>
      <div className="space-y-2 text-14 text-gray-700">
        <p><b>{closed?.name}</b> 측정 기간은 <b>{closed?.period}</b>입니다.</p>
        <p>측정 기간 내에 <b>네이버 스마트플레이스 청주점</b>에서 예약하신 뒤 방문해주세요.</p>
      </div>
      <ModalActions>
        <Button type="button" size="small" onClick={()=>dialog.current?.close()}>확인</Button>
      </ModalActions>
    </ModalDialog></>;
}
