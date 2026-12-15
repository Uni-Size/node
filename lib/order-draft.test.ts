import { describe, expect, it } from "vitest";
import { restoreOrderDraft } from "./order-draft";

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
    const current = { ...product, skus: [{ id: "size-68" }], alterations: [] };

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
