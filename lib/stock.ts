// 들어온 개수를 앞(오래된 주문)부터 나눠 준다. 주문 품목 한 줄은 통째로만 입고한다 —
// 줄 수량이 남은 개수보다 크면 건너뛰고 다음 줄로(남은 개수로 받을 수 있는 뒤 주문을 먼저 채운다).
// ponytail: 줄을 쪼개 일부만 입고하지 않는다. 한 줄 수량이 큰 주문이 많아지면 품목 줄 분할을 검토.
export function allocate<T extends { quantity: number }>(items: T[], count: number) {
  const picked: T[] = [];
  let left = count;
  for (const item of items) {
    if (item.quantity > left) continue;
    picked.push(item);
    left -= item.quantity;
  }
  return { picked, left };
}
