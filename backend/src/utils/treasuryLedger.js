const { HttpError } = require('./http');
const { parsePositiveInt, roundMoney } = require('./routeHelpers');

const PAYMENT_METHOD_TREASURY_NAMES = {
  cash: ['درج النقدية', 'نقدي', 'كاش'],
  visa: ['فيزا', 'visa'],
  instapay: ['انستاباي', 'إنستاباي', 'instapay'],
  wallet: ['محفظة', 'wallet'],
};

const normalizeText = (v) => String(v || '').trim().toLowerCase();

const resolveTreasuryForPayment = async (
  client,
  { treasuryId = null, paymentMethod = 'cash', requireActive = true } = {}
) => {
  const requestedId = parsePositiveInt(treasuryId);
  if (requestedId) {
    const res = await client.query(
      `SELECT id, name, balance, is_active, COALESCE(is_system_default, FALSE) AS is_system_default
       FROM treasuries
       WHERE id = $1
       FOR UPDATE`,
      [requestedId]
    );
    if (!res.rows.length) {
      throw new HttpError(404, 'الخزينة المختارة غير موجودة');
    }
    const tr = res.rows[0];
    if (requireActive && tr.is_active === false) {
      throw new HttpError(400, 'الخزينة المختارة غير نشطة');
    }
    return tr;
  }

  const allRes = await client.query(
    `SELECT id, name, balance, is_active, COALESCE(is_system_default, FALSE) AS is_system_default
     FROM treasuries
     WHERE is_active = TRUE
     ORDER BY COALESCE(is_system_default, FALSE) DESC, id ASC
     FOR UPDATE`
  );
  const accounts = allRes.rows;
  if (!accounts.length) return null;

  const methodKey = normalizeText(paymentMethod);
  const aliases = PAYMENT_METHOD_TREASURY_NAMES[methodKey] || [];
  for (const alias of aliases) {
    const found = accounts.find((a) => normalizeText(a.name).includes(normalizeText(alias)));
    if (found) return found;
  }

  return accounts.find((a) => a.is_system_default) || accounts[0];
};

const applyTreasuryMovement = async (
  client,
  {
    voucherType,
    amount,
    treasuryId = null,
    paymentMethod = 'cash',
    partyType = null,
    partyId = null,
    categoryId = null,
    notes = '',
    userId = null,
    voucherDatetime = null,
    enforceSufficientBalance = true,
  }
) => {
  const roundedAmount = roundMoney(amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    return null;
  }
  if (voucherType !== 'in' && voucherType !== 'out') {
    throw new HttpError(400, 'نوع حركة الخزينة غير صالح');
  }

  const treasury = await resolveTreasuryForPayment(client, { treasuryId, paymentMethod });
  if (!treasury) {
    if (parsePositiveInt(treasuryId)) {
      throw new HttpError(404, 'الخزينة المختارة غير موجودة');
    }
    return null;
  }

  const currentBalance = roundMoney(treasury.balance);
  if (voucherType === 'out' && enforceSufficientBalance && currentBalance < roundedAmount) {
    throw new HttpError(400, `رصيد الخزينة (${treasury.name}) غير كافٍ لإتمام العملية`);
  }

  const nextBalance = roundMoney(
    voucherType === 'in' ? currentBalance + roundedAmount : currentBalance - roundedAmount
  );

  await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [nextBalance, treasury.id]);

  const voucherRes = await client.query(
    `INSERT INTO treasury_vouchers (
       voucher_type, amount, treasury_id, party_type, party_id, category_id,
       notes, voucher_datetime, user_id
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()), $9)
     RETURNING *`,
    [
      voucherType,
      roundedAmount,
      treasury.id,
      partyType,
      partyId,
      categoryId,
      String(notes || '').trim(),
      voucherDatetime,
      userId,
    ]
  );

  return {
    treasury_id: treasury.id,
    treasury_name: treasury.name,
    previous_balance: currentBalance,
    new_balance: nextBalance,
    voucher: voucherRes.rows[0],
  };
};

module.exports = {
  resolveTreasuryForPayment,
  applyTreasuryMovement,
};
