import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { PRIVACY_OFFICER as officer, POLICY_EFFECTIVE_DATE, PROCESSOR_NAME, RETENTION_YEARS, consentNotice, studentPhoneNotice } from "@/lib/privacy";

// 개인정보 처리방침(법 제30조). 문구를 바꾸면 lib/privacy.ts의 시행일도 바꾼다.
const sections: [string, React.ReactNode][] = [
  ["1. 처리 목적", <p key="p">개인정보는 다음 목적으로만 처리하며, 목적이 바뀌면 다시 동의를 받습니다: {consentNotice.purpose}.</p>],
  ["2. 처리 항목", <ul key="i" className="list-disc pl-5"><li>필수: {consentNotice.items}</li><li>선택: {studentPhoneNotice.items}</li><li>매장 직원: 이름, 아이디, 비밀번호(암호화 저장), 접속·작업 기록</li><li>자동 수집: 로그인 유지용 쿠키, 접속 기록</li></ul>],
  ["3. 만 14세 미만 아동", <p key="c">학생 정보는 학부모(법정대리인)가 휴대폰 인증 후 직접 입력하며, 입력 전에 법정대리인 동의를 받고 동의 확인 사실을 학부모 휴대폰 문자로 알립니다.</p>],
  ["4. 보유 기간", <p key="r">마지막 주문 처리일로부터 {RETENTION_YEARS}년간 보관합니다. 다른 법령이 보존을 요구하는 경우 그 기간 동안 해당 정보만 분리해 보관합니다.</p>],
  ["5. 파기 절차와 방법", <p key="d">보유 기간이 지난 정보는 매년 시즌 종료 후 확인해 지체 없이 파기합니다. 전자 파일은 복구할 수 없도록 삭제하고, 출력물은 분쇄합니다. 파기 일시는 기록으로 남깁니다.</p>],
  ["6. 제3자 제공", <p key="t">개인정보를 제3자에게 제공하지 않습니다. 법령에 근거가 있는 경우는 예외입니다.</p>],
  ["7. 처리 위탁", <ul key="w" className="list-disc pl-5"><li>Amazon Web Services(AWS): 서버·데이터베이스·백업 보관(서울 리전)</li><li>Cloudflare, Inc.: 도메인 관리, 보안 연결(HTTPS) 중계</li><li>솔라피(Solapi): 인증번호·안내 문자 발송</li></ul>],
  ["8. 국외 이전", <p key="o">개인정보는 국내(AWS 서울 리전)에 저장합니다. 다만 접속 보안 중계를 위해 Cloudflare, Inc.(미국)의 네트워크를 경유하며, 이때 전송되는 정보는 중계 즉시 처리되고 Cloudflare에 저장되지 않습니다.</p>],
  ["9. 정보주체와 법정대리인의 권리", <p key="g">학부모(법정대리인)와 학생은 언제든 개인정보 열람·정정·삭제·처리 정지와 동의 철회를 요청할 수 있습니다. 매장 방문, 전화 또는 이메일({officer.phone}, {officer.email})로 요청하시면 10일 이내에 처리하고 결과를 알려드립니다.</p>],
  ["10. 안전성 확보 조치", <p key="s">전송 구간 암호화(HTTPS), 저장 데이터 암호화, 비밀번호 암호화 저장, 직원별 계정과 권한 관리, 관리자 조회·작업 기록 보관(1년 이상), 외부에서 접근할 수 없는 데이터베이스 운영.</p>],
  ["11. 쿠키", <p key="k">로그인 상태 유지를 위한 쿠키만 사용하며, 브라우저 설정에서 거부할 수 있습니다. 거부하면 로그인이 유지되지 않습니다.</p>],
  ["12. 개인정보 보호책임자", <p key="b">{officer.name} · 전화 {officer.phone} · 이메일 {officer.email}</p>],
  ["13. 권익 침해 구제", <ul key="h" className="list-disc pl-5"><li>개인정보침해신고센터 (국번 없이) 118</li><li>개인정보분쟁조정위원회 1833-6972</li><li>대검찰청 사이버수사과 (국번 없이) 1301</li><li>경찰청 사이버수사국 (국번 없이) 182</li></ul>],
];

export default function PrivacyPage() {
  return (
    <MobileShell backHref="/" title={<Brand small/>}>
      <article className="px-7 py-8 text-14 leading-relaxed text-gray-700 break-keep">
        <h1 className="text-24 font-bold text-gray-900">개인정보 처리방침</h1>
        <p className="mt-2 text-12 text-gray-500">시행일 {POLICY_EFFECTIVE_DATE}</p>
        <p className="mt-4">{PROCESSOR_NAME}(이하 &lsquo;매장&rsquo;)은 「개인정보 보호법」에 따라 학생과 학부모의 개인정보를 보호하고 관련 고충을 원활하게 처리하기 위해 다음과 같이 개인정보 처리방침을 둡니다.</p>
        {sections.map(([title, body]) => <section key={title} className="mt-6"><h2 className="mb-2 text-16 font-semibold text-gray-900">{title}</h2>{body}</section>)}
      </article>
    </MobileShell>
  );
}
