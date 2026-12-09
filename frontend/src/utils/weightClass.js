// Canister is a special LPG tank type stored as weight_class = 0.
export const CANISTER_WEIGHT_CLASS = 0;
export const TANK_WEIGHT_CLASSES = [2.7, 5, 11, 22, 50];
export const PRODUCT_WEIGHT_CLASSES = [...TANK_WEIGHT_CLASSES, CANISTER_WEIGHT_CLASS];

export function isCanisterWeight(weightClass) {
  return weightClass !== null && weightClass !== undefined && weightClass !== ""
    && Number(weightClass) === CANISTER_WEIGHT_CLASS;
}

function formatKg(weightClass) {
  const normalized = Number(weightClass);
  return Number.isInteger(normalized)
    ? `${normalized}`
    : normalized.toFixed(1).replace(/\.0$/, "");
}

// "Canister" or "11kg"
export function formatWeightLabel(weightClass) {
  if (isCanisterWeight(weightClass)) return "Canister";
  return `${formatKg(weightClass)}kg`;
}

// "Canister" or "11 kg"
export function formatWeightLabelSpaced(weightClass) {
  if (isCanisterWeight(weightClass)) return "Canister";
  return `${formatKg(weightClass)} kg`;
}

// Sort key that lists Canister after the kg weight classes.
export function weightSortValue(weightClass) {
  return isCanisterWeight(weightClass) ? Number.POSITIVE_INFINITY : Number(weightClass);
}

// A product swaps a filled tank for the customer's empty unless it is a
// non-tradeable Canister.
export function isProductTradeable(product) {
  if (!product) return true;
  if (!isCanisterWeight(product.weight_class)) return true;
  return product.is_tradeable !== false;
}
