import { describe, expect, it } from "vitest";
import { groupExchangeCards, pickOnlySizes, restoreOrderDraft, switchReceive } from "./order-draft";

const product = {
  id: "pants",
  supported: 1,
  recommended: "size-68",
  hidden: false,
  exchangeTo: ["skirt"],
  skus: [{ id: "size-68" }, { id: "size-71" }],
  alterations: [{ id: "length" }],
};
const exchange = { ...product, id: "skirt", hidden: true, skus: [{ id: "size-65" }] };

describe("사이즈가 하나뿐인 품목", () => {
  const tie = { ...product, id: "tie", exchangeTo: [], skus: [{ id: "free" }] };
  it("지원 품목은 사이즈를 골라 둔다", () => {
    expect(restoreOrderDraft([tie]).rows.tie).toMatchObject({ skuId: "free", extra: 0 });
  });
  it("사는 품목은 사이즈만 고르고 수량은 0이라 저절로 주문되지 않는다", () => {
    expect(restoreOrderDraft([{ ...tie, supported: 0 }]).rows.tie).toMatchObject({ skuId: "free", extra: 0 });
  });
  it("직접 올린 수량은 그대로 둔다", () => {
    const rows = { tie: { receive: "tie", skuId: "free", extra: 2, more: [], alts: {} } };
    expect(pickOnlySizes([{ ...tie, supported: 0 }], rows)).toEqual(rows);
  });
  it("교체로 받을 품목의 사이즈가 하나면 바꾼 뒤에도 골라 둔다", () => {
    const rows = switchReceive(restoreOrderDraft([product, exchange]).rows, new Map(), "pants", "skirt", () => undefined);
    expect(pickOnlySizes([product, exchange], rows).pants).toMatchObject({ receive: "skirt", skuId: "size-65" });
  });
});

describe("주문 임시 입력", () => {
  it("교체 품목, 사이즈, 추가 수량, 수선 정보를 복원한다", () => {
    const saved = {
      manualSizeSelection: true,
      rows: {
        pants: {
          receive: "skirt", skuId: "size-65", extra: 2, more: [{ skuId: "", qty: 1 }],
          alts: { length: "38" },
        },
      },
    };
    expect(restoreOrderDraft([product, exchange], JSON.stringify(saved))).toEqual(saved);
  });

  it("이전 초안의 자동 선택 가능성이 있는 사이즈는 비우고 수량과 수선 정보는 유지한다", () => {
    const row = { receive: "pants", skuId: "size-68", extra: 2, more: [], alts: { length: "38" } };
    const restored = restoreOrderDraft([product], JSON.stringify({ rows: { pants: row } }));

    expect(restored.rows.pants).toEqual({ ...row, skuId: "" });
  });

  it("판매가 끝난 사이즈와 수선 옵션을 지우고 명시적으로 비운 사이즈를 보존한다", () => {
    const saved = restoreOrderDraft([product]);
    saved.rows.pants.skuId = "";
    saved.rows.pants.more = [{ skuId: "size-71", qty: 1 }];
    saved.rows.pants.alts.length = "38";
    const current = { ...product, skus: [{ id: "size-68" }, { id: "size-75" }], alterations: [] };

    expect(restoreOrderDraft([current], JSON.stringify(saved)).rows.pants).toMatchObject({
      skuId: "", more: [], alts: {},
    });
  });

  it("저장된 값이 없거나 손상됐으면 현재 판매 품목의 기본값을 사용한다", () => {
    expect(restoreOrderDraft([product], "{broken")).toEqual(restoreOrderDraft([product]));
    expect(restoreOrderDraft([product]).rows.pants.skuId).toBe("");
  });

  it("지원 없는 품목의 수량을 0으로 변경하면 초안 복원 후에도 유지한다", () => {
    const optional = { ...product, supported: 0 };
    const saved = restoreOrderDraft([optional]);
    saved.rows.pants.skuId = "size-68";
    saved.rows.pants.extra = 0;

    expect(restoreOrderDraft([optional], JSON.stringify(saved)).rows.pants.extra).toBe(0);
  });
});

describe("교체 품목 묶음", () => {
  const card = (id: string, supported: number, exchangeTo: string[] = []) => ({ id, supported, exchangeTo });
  const jacket = card("jacket", 1);
  const skirt = card("skirt", 1, ["pants"]);
  const pants = card("pants", 0, ["skirt"]);
  const vest = card("vest", 1);
  const extraSkirt = card("purchase:skirt", 0);
  const all = [jacket, skirt, pants, vest, extraSkirt];
  const ids = (groups: { id: string }[][]) => groups.map((g) => g.map((c) => c.id));

  it("치마→바지로 바꾸면 치마 추가 구입 카드가 맨 아래가 아니라 치마 묶음 안에 온다", () => {
    expect(ids(groupExchangeCards(all, [jacket, skirt, vest, extraSkirt])))
      .toEqual([["jacket"], ["skirt", "purchase:skirt"], ["vest"]]);
  });

  it("교체 전에는 지원 품목과 바꿔 받을 품목이 한 묶음이다", () => {
    expect(ids(groupExchangeCards(all, [jacket, skirt, pants, vest])))
      .toEqual([["jacket"], ["skirt", "pants"], ["vest"]]);
  });
});

describe("받을 품목 바꾸기", () => {
  const blank = (receive: string, extra = 0) => ({ receive, skuId: "", extra, more: [], alts: {} });
  const cardFor = (id: string) => (id === "skirt" ? "purchase:skirt" : id);

  it("바지로 바꾸면 바지 추가 구입 카드 입력이 지원 카드로 합쳐지고 바지 카드는 비워진다", () => {
    const rows = {
      skirt: { receive: "skirt", skuId: "skirt-66", extra: 0, more: [], alts: {} },
      pants: { receive: "pants", skuId: "pants-68", extra: 1, more: [], alts: { length: "34" } },
      "purchase:skirt": blank("purchase:skirt", 1),
    };
    const patch = switchReceive(rows, new Map(), "skirt", "pants", cardFor);
    expect(patch.skirt).toMatchObject({ receive: "pants", skuId: "pants-68", extra: 1, alts: { length: "34" } });
    expect(patch.pants.skuId).toBe("");
  });

  it("다시 치마로 바꾸면 돈 내고 산 바지는 바지 카드로 가고, 돌아오면 무료분 기장이 되살아난다", () => {
    const memory = new Map();
    const rows = {
      skirt: { receive: "pants", skuId: "pants-68", extra: 1, more: [], alts: { length: "34" } },
      pants: blank("pants", 1),
      "purchase:skirt": blank("purchase:skirt", 1),
    };
    const back = switchReceive(rows, memory, "skirt", "skirt", cardFor);
    expect(back.skirt).toMatchObject({ receive: "skirt", skuId: "", extra: 0 });
    expect(back.pants).toMatchObject({ skuId: "pants-68", extra: 1, alts: { length: "34" } });

    const again = switchReceive({ ...rows, ...back }, memory, "skirt", "pants", cardFor);
    expect(again.skirt).toMatchObject({ receive: "pants", skuId: "pants-68", extra: 1, alts: { length: "34" } }); // 무료 1 + 바지 카드에서 돌아온 1
    expect(again.pants.skuId).toBe("");
  });
});
