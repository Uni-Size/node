// 개인정보 고지 문구: 동의 화면과 처리방침 페이지가 같은 내용을 쓴다. 바꾸면 처리방침 시행일도 바꾼다.
export const RETENTION_YEARS = 5; // 파기 스크립트(prisma/purge-expired.ts)도 이 값을 쓴다

// 개인정보처리자(처리방침·동의 확인 문자에 같은 이름을 쓴다)
export const PROCESSOR_NAME = "유니사이즈·스마트학생복 청주점";

export const PRIVACY_OFFICER = { name: "한기선", phone: "010-4810-2606", email: "unisize.info@gmail.com" };

export const consentNotice = {
  items: "학부모 휴대폰 번호, 학생 이름·생년월일·성별·입학 학교·입학 연도·학년·출신 학교·키·몸무게·허리둘레(선택), 주문·결제·수령 기록, 택배 주소(택배 수령 시)",
  purpose: "교복 사이즈 측정·추천, 주문·결제·수선·배송 처리, 준비 완료 안내 문자, 형제·자매 학생 묶음 관리",
  retention: `마지막 주문 처리일로부터 ${RETENTION_YEARS}년, 이후 지체 없이 파기`,
  refusal: "동의를 거부할 수 있습니다. 다만 거부하면 온라인 측정 등록과 주문을 이용할 수 없습니다.",
};

export const studentPhoneNotice = {
  items: "학생 휴대폰 번호",
  purpose: "수령·준비 안내 시 학생 본인 연락",
  retention: `마지막 주문 처리일로부터 ${RETENTION_YEARS}년`,
  refusal: "선택 항목이라 동의하지 않아도 이용에 제한이 없습니다.",
};

// 법 시행령 제17조의2 제1항 제1호: 동의 표시를 확인했음을 법정대리인 휴대폰 문자로 알린다.
// SMS 한도(90바이트, 한글 2바이트)를 넘으면 LMS로 비싸게 나간다. 날짜는 수신 시각·consentedAt에 남으므로 뺐다.
export const consentConfirmText = `[${PROCESSOR_NAME}] 법정대리인 개인정보 수집·이용 동의가 확인되었습니다.`;

export const POLICY_EFFECTIVE_DATE = "2026년 12월 13일";
