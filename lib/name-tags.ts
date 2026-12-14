export const NAME_TAG_ATTACHMENT_PRICE = 2_000;
export const MAX_NAME_TAG_BUNDLES = 20;

export const nameTagBundleTotal = (order: { nameTagBundleQty?: number; nameTagBundlePrice?: number }) =>
  (order.nameTagBundleQty ?? 0) * (order.nameTagBundlePrice ?? 0);

export const nameTagAttachmentTotal = (item: { nameTagAttachmentQty?: number }) =>
  (item.nameTagAttachmentQty ?? 0) * NAME_TAG_ATTACHMENT_PRICE;
