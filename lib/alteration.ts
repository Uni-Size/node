// 바지 기장 수선은 줄일 길이(cm)가 아니라 원하는 총 길이를 인치(inch)로 받는다.
// 수선 종류 이름은 어드민이 정하므로 이름에 "기장"이 들어가면 기장 수선으로 본다.
export const isLengthAlteration = (name: string) => name.includes("기장");

// 기장은 10~60인치 숫자만 받는다. 다른 수선은 내용이 비어 있지만 않으면 된다.
export const badAlterationNote = (name: string, note: string) =>
  isLengthAlteration(name) ? !(Number(note) >= 10 && Number(note) <= 60) : !note;

// 주문 품목에 남기는 수선 메모. 예: "바지 기장: 총 길이 38inch", "소매 길이: 1cm 줄임"
export const alterationNote = (name: string, note: string) =>
  `${name}: ${isLengthAlteration(name) ? `총 길이 ${Number(note)}inch` : note}`;
