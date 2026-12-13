"use client";
import { createContext, useCallback, useContext, useEffect, useId, useState } from "react";

// 어드민 주문 상세: 품목을 추가하거나 사이즈·수량을 고치는 중(저장 전·저장 중)에는 결제·준비 완료 버튼을 막는다.
// 금액·준비 대상이 바뀌는 중에 결제·준비를 누르면 바뀌기 전 기준으로 처리되기 때문. Provider 밖(주문 목록 등)은 막지 않는다.
const EditLock = createContext<{ locked: boolean; set: (id: string, on: boolean) => void }>({ locked: false, set: () => {} });

export function EditLockProvider({ children }: { children: React.ReactNode }) {
  const [editing, setEditing] = useState<string[]>([]);
  const set = useCallback((id: string, on: boolean) => setEditing((list) => (on ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id))), []);
  return <EditLock.Provider value={{ locked: editing.length > 0, set }}>{children}</EditLock.Provider>;
}

/** 이 컴포넌트가 편집 중임을 알린다(언마운트되면 풀린다). */
export function useEditing(active: boolean) {
  const id = useId();
  const { set } = useContext(EditLock);
  useEffect(() => {
    set(id, active);
    return () => set(id, false);
  }, [id, active, set]);
}

export const useEditLocked = () => useContext(EditLock).locked;
export const LOCKED_TITLE = "품목 추가·수정을 먼저 저장해주세요";
