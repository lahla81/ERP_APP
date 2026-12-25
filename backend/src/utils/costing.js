const toNum = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const roundCost = (v) => Number(Math.max(0, v).toFixed(4));

const calcWeightedAvgOnBuy = (oldQty, oldAvg, addQty, addCost) => {
  const q0 = Math.max(0, toNum(oldQty));
  const c0 = Math.max(0, toNum(oldAvg));
  const q1 = Math.max(0, toNum(addQty));
  const c1 = Math.max(0, toNum(addCost));
  const total = q0 + q1;
  return total <= 0 ? roundCost(c1) : roundCost((q0 * c0 + q1 * c1) / total);
};

const calcWeightedAvgOnPurchaseReturn = (oldQty, oldAvg, retQty, retCost) => {
  const q0 = Math.max(0, toNum(oldQty));
  const c0 = Math.max(0, toNum(oldAvg));
  const q1 = Math.max(0, toNum(retQty));
  const c1 = Math.max(0, toNum(retCost));
  const rem = q0 - q1;
  if (rem <= 0) return roundCost(c0);
  const val = q0 * c0 - q1 * c1;
  return val <= 0 ? 0 : roundCost(val / rem);
};

module.exports = { calcWeightedAvgOnBuy, calcWeightedAvgOnPurchaseReturn };
