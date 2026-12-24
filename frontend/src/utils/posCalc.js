export const getProductPrice = (product) => Number(product.price ?? product.sale_price ?? 0);
export const getProductStock = (product) => Number(product.stock ?? product.stock_qty ?? 0);

export const getInvoicePaymentStatus = (invoice) => {
  if (invoice.payment_status) return invoice.payment_status;
  if (String(invoice.payment_method || '').toLowerCase() === 'credit') return 'UNPAID';
  if (Number(invoice.remaining_amount || 0) > 0) return 'PARTIAL';
  return 'PAID';
};

export function computeInvoiceTotals({
  cart = [],
  discount = '',
  deliveryFee = '',
  extraChargeRate = '',
  extraChargeValue = '',
  paymentMode = 'cash',
  paidAmount = '',
}) {
  const subtotal = Number(
    cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0), 0).toFixed(2)
  );
  const uniqueItemsCount = cart.length;
  const totalCartUnits = Number(
    cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0).toFixed(3)
  );

  const discountValue = Number(discount || 0);
  const deliveryFeeValue = Number(deliveryFee || 0);
  const safeDeliveryFee = Number.isFinite(deliveryFeeValue) && deliveryFeeValue > 0 ? deliveryFeeValue : 0;

  const extraRateRaw = extraChargeRate === '' ? 0 : Number(extraChargeRate);
  const extraValRaw = extraChargeValue === '' ? 0 : Number(extraChargeValue);
  const safeExtraRate = Number.isFinite(extraRateRaw) && extraRateRaw > 0 ? extraRateRaw : 0;
  const safeExtraVal = Number.isFinite(extraValRaw) && extraValRaw > 0 ? extraValRaw : 0;

  const baseAfterDiscount = Math.max(0, subtotal - discountValue);
  const extraChargeAmount = Number(
    (safeExtraVal + (baseAfterDiscount * safeExtraRate) / 100).toFixed(2)
  );
  const finalTotal = Math.max(
    0,
    Number((baseAfterDiscount + safeDeliveryFee + extraChargeAmount).toFixed(2))
  );

  const isCreditMode = paymentMode === 'credit';
  const isPartialMode = paymentMode === 'partial';
  const isCashMode = paymentMode === 'cash';

  const hasPaidInput = isCashMode && paidAmount !== '';
  const changeDue = hasPaidInput ? Math.max(0, Number((Number(paidAmount) - finalTotal).toFixed(2))) : 0;

  const partialPaidNumeric = isPartialMode && paidAmount !== '' ? Number(paidAmount) : 0;
  const partialRemaining = isPartialMode
    ? Math.max(0, Number((finalTotal - (Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0)).toFixed(2)))
    : 0;

  return {
    subtotal,
    uniqueItemsCount,
    totalCartUnits,
    discountValue,
    deliveryFeeValue,
    safeDeliveryFee,
    extraRateRaw,
    extraValRaw,
    safeExtraRate,
    safeExtraVal,
    extraChargeAmount,
    finalTotal,
    isCreditMode,
    isPartialMode,
    isCashMode,
    hasPaidInput,
    changeDue,
    partialPaidNumeric,
    partialRemaining,
  };
}