// 마지막으로 본 어드민 목록(검색·필터·페이지 포함). 상세에서 돌아갈 때 그 조건 그대로 연다.
// 목록 하나만 기억한다: 다른 목록을 거쳐 왔으면 예전 검색 조건을 되살리지 않는다. 탭마다 따로(sessionStorage).
const KEY = "unisize:last-list";
const DIALOG_PARAMS = ["edit", "copy", "add"]; // 열려 있던 팝업은 다시 열지 않는다

export function rememberList(pathname: string, query: string) {
  const params = new URLSearchParams(query);
  for (const name of DIALOG_PARAMS) params.delete(name);
  try { sessionStorage.setItem(KEY, params.size ? `${pathname}?${params}` : pathname); } catch { /* 저장이 막히면 조건 없이 돌아간다 */ }
}

// href가 마지막으로 본 목록이면 조건을 붙인 주소, 아니면 href 그대로
export function lastListHref(href: string) {
  try {
    const last = sessionStorage.getItem(KEY);
    return last?.split("?")[0] === href ? last : href;
  } catch { return href; }
}
