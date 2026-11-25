const crypto = require('node:crypto');
const dataStore = require('./dataStore');

function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

function getStripeClient() {
  if (process.env.NODE_ENV === 'test' || process.env.ZBIXO_PIX_SANDBOX === '1') return null;
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (!key || key.includes('sua_') || key.includes('placeholder') || key.includes('YOUR') || key.includes('...')) {
    return null;
  }
  try {
    return require('stripe')(key);
  } catch {
    return null;
  }
}

async function getTenantLimits() {
  const mem = dataStore.getMemoryStore().tenantBase;
  if (dataStore.isPgActive()) {
    try {
      const r = await dataStore.pool.query('SELECT * FROM public.tenant_bases WHERE slug = $1 LIMIT 1', ['megabixo']);
      if (r.rows.length > 0) {
        const row = r.rows[0];
        return {
          minimum_recharge: Number(row.minimum_recharge || mem.minimum_recharge),
          limit_withdraw_min: Number(row.limit_withdraw_min || mem.limit_withdraw_min),
          limit_withdraw_max: Number(row.limit_withdraw_max || mem.limit_withdraw_max),
          limit_withdraw_daily: Number(row.limit_withdraw_daily || mem.limit_withdraw_daily),
          limit_qtd_withdraw_daily: Number(row.limit_qtd_withdraw_daily || mem.limit_qtd_withdraw_daily),
          cashout_tax: Number(row.cashout_tax || mem.cashout_tax)
        };
      }
    } catch { /* fallback */ }
  }
  return mem;
}

async function getBalances(userId) {
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  return {
    saldo: round2(user.saldo),
    saldo_premio: round2(user.saldo_premio),
    saldo_bonus: round2(user.saldo_bonus),
    formatted: [
      {
        account: 'JB',
        balance: [
          { type: 'PREMIO', value: round2(user.saldo_premio) },
          { type: 'SALDO', value: round2(user.saldo) },
          { type: 'BONUS', value: round2(user.saldo_bonus) }
        ]
      }
    ]
  };
}

async function adjustBalance(userId, { balanceType = 'SALDO', delta, txType, description, idempotencyKey = null, metadata = {} }) {
  const amt = round2(delta);
  const typeNorm = String(balanceType).toUpperCase();

  if (dataStore.isPgActive()) {
    try {
      const r = await dataStore.pool.query(
        'SELECT * FROM public.zbixo_adjust_wallet_balance($1::uuid, $2::text, $3::numeric, $4::text, $5::text, $6::text, $7::jsonb)',
        [userId, typeNorm, amt, txType, description, idempotencyKey, JSON.stringify(metadata)]
      );
      if (r.rows.length > 0) {
        return {
          saldo: Number(r.rows[0].new_saldo),
          saldo_premio: Number(r.rows[0].new_premio),
          saldo_bonus: Number(r.rows[0].new_bonus),
          txId: r.rows[0].tx_id
        };
      }
    } catch (err) {
      if (err.message?.includes('INSUFFICIENT')) {
        throw Object.assign(new Error('Saldo insuficiente.'), { statusCode: 400 });
      }
      if (process.env.ZBIXO_STRICT_PG === '1' || !dataStore.isConnectionOrSchemaError(err)) {
        throw err;
      }
    }
  }

  const mem = dataStore.getMemoryStore();
  if (idempotencyKey) {
    const existing = mem.transacoes.find((t) => t.idempotencyKey === idempotencyKey);
    if (existing) {
      const u = await dataStore.findUserById(userId);
      return { saldo: u.saldo, saldo_premio: u.saldo_premio, saldo_bonus: u.saldo_bonus, txId: existing.id, alreadyProcessed: true };
    }
  }

  const user = mem.users.find((u) => u.id === userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });

  const field = typeNorm === 'PREMIO' ? 'saldo_premio' : typeNorm === 'BONUS' ? 'saldo_bonus' : 'saldo';
  const nextVal = round2((user[field] || 0) + amt);
  if (nextVal < 0) {
    throw Object.assign(new Error(`Saldo ${typeNorm} insuficiente.`), { statusCode: 400 });
  }
  user[field] = nextVal;

  const txId = crypto.randomUUID();
  mem.transacoes.unshift({
    id: txId,
    user_id: userId,
    tipo: txType,
    valor: Math.abs(amt),
    taxa: 0,
    status: 'concluido',
    balance_type: typeNorm,
    descricao: description,
    idempotencyKey,
    metadata,
    created_at: new Date().toISOString()
  });

  return {
    saldo: round2(user.saldo),
    saldo_premio: round2(user.saldo_premio),
    saldo_bonus: round2(user.saldo_bonus),
    txId
  };
}

/**
 * Debit bet stake using SALDO first, then BONUS (when allowBonus is true).
 */
async function debitForWager(userId, amount, { txType = 'aposta', description = 'Aposta', allowBonus = true, metadata = {} } = {}) {
  const stake = round2(amount);
  if (!(stake > 0)) throw Object.assign(new Error('Valor da aposta inválido.'), { statusCode: 400 });

  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });

  const available = round2(user.saldo + (allowBonus ? user.saldo_bonus : 0));
  if (available < stake) {
    throw Object.assign(new Error('Saldo insuficiente para realizar esta operação.'), { statusCode: 400 });
  }

  const fromSaldo = round2(Math.min(user.saldo, stake));
  const fromBonus = round2(stake - fromSaldo);
  let latest = null;
  if (fromSaldo > 0) {
    latest = await adjustBalance(userId, { balanceType: 'SALDO', delta: -fromSaldo, txType, description, metadata });
  }
  if (fromBonus > 0) {
    latest = await adjustBalance(userId, { balanceType: 'BONUS', delta: -fromBonus, txType, description, metadata });
  }
  return { ...(latest || (await getBalances(userId))), fromSaldo, fromBonus };
}

async function convertPremioToSaldo(userId, amount) {
  const val = round2(amount);
  if (!(val > 0)) throw Object.assign(new Error('Informe um valor maior que zero.'), { statusCode: 400 });

  const idempBase = `balchg_${crypto.randomUUID()}`;
  await adjustBalance(userId, {
    balanceType: 'PREMIO',
    delta: -val,
    txType: 'conversao_saida',
    description: 'Transferência Prêmio -> Saldo',
    idempotencyKey: `${idempBase}_out`
  });
  return adjustBalance(userId, {
    balanceType: 'SALDO',
    delta: val,
    txType: 'conversao_entrada',
    description: 'Crédito Prêmio -> Saldo',
    idempotencyKey: `${idempBase}_in`
  });
}

function buildSandboxBrCode(chargeId, amount) {
  const amtStr = round2(amount).toFixed(2);
  const shortId = chargeId.replace(/-/g, '').slice(0, 16).toUpperCase();
  return `00020126580014BR.GOV.BCB.PIX0136zbixo-${shortId}@pix.sandbox520400005303986540${amtStr.length}${amtStr}5802BR5913ZBIXO LOTERIAS6009SAO PAULO62070503***6304ZBIX`;
}

function buildInlineQrSvgDataUrl(text) {
  const escaped = String(text).slice(0, 28);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180"><rect width="180" height="180" fill="#fff"/><rect x="16" y="16" width="44" height="44" fill="#111"/><rect x="120" y="16" width="44" height="44" fill="#111"/><rect x="16" y="120" width="44" height="44" fill="#111"/><rect x="74" y="74" width="32" height="32" fill="#c9a058"/><text x="90" y="172" font-size="8" text-anchor="middle" fill="#333">${escaped}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

async function createPixCharge(userId, amount, account = 'JB') {
  const limits = await getTenantLimits();
  const minVal = limits.minimum_recharge || 1;
  const val = round2(amount);
  if (!val || val < minVal) {
    throw Object.assign(new Error(`Valor mínimo para recarga é R$ ${minVal.toFixed(2)}.`), { statusCode: 400 });
  }

  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });

  const chargeId = crypto.randomUUID();
  let externalId = `pi_sandbox_${chargeId.slice(0, 12)}`;
  let copiaCola = buildSandboxBrCode(chargeId, val);
  let qrCode = buildInlineQrSvgDataUrl(copiaCola);
  let expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  const stripe = getStripeClient();
  if (stripe) {
    try {
      const pi = await stripe.paymentIntents.create({
        amount: Math.round(val * 100),
        currency: 'brl',
        payment_method_types: ['pix'],
        payment_method_data: { type: 'pix' },
        confirm: true,
        description: `Recarga ZBIXO — ${user.nome}`,
        metadata: { user_id: userId, cpf: user.cpf, charge_id: chargeId }
      });
      externalId = pi.id;
      const pixData = pi.next_action?.pix_display_qr_code;
      if (pixData?.data) copiaCola = pixData.data;
      if (pixData?.image_url_png) qrCode = pixData.image_url_png;
      if (pixData?.expires_at) expiresAt = new Date(pixData.expires_at * 1000).toISOString();
    } catch (err) {
      if (process.env.ZBIXO_STRICT_STRIPE === '1') throw err;
    }
  }

  const mem = dataStore.getMemoryStore();
  const record = {
    id: chargeId,
    user_id: userId,
    amount: val,
    account,
    qrCode,
    copiaCola,
    status: 'PENDING',
    externalId,
    expiresAt,
    created_at: new Date().toISOString()
  };
  mem.pixCharges.unshift(record);
  mem.transacoes.unshift({
    id: crypto.randomUUID(),
    user_id: userId,
    tipo: 'deposito',
    valor: val,
    taxa: 0,
    status: 'pendente',
    stripe_payment_intent_id: externalId,
    descricao: 'Recarga PIX',
    balance_type: 'SALDO',
    created_at: record.created_at
  });

  if (dataStore.isPgActive()) {
    try {
      await dataStore.pool.query(
        `INSERT INTO public.pix_charges (id, user_id, amount, account, qr_code, copia_cola, status, external_id, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8)`,
        [chargeId, userId, val, account, qrCode, copiaCola, externalId, expiresAt]
      );
      await dataStore.pool.query(
        `INSERT INTO public.transacoes (user_id, tipo, valor, status, stripe_payment_intent_id, descricao, balance_type)
         VALUES ($1, 'deposito', $2, 'pendente', $3, 'Recarga PIX', 'SALDO')`,
        [userId, val, externalId]
      );
    } catch { /* fallback already recorded in memory if local PG unavailable */ }
  }

  return record;
}

async function resolveDepositBonusAmount(amount) {
  const val = round2(amount);
  let promos = [];
  if (dataStore.isPgActive()) {
    try {
      const r = await dataStore.pool.query(
        `SELECT bonus_percent, min_deposit FROM public.promocoes_ofertas WHERE active = TRUE`
      );
      if (r.rows?.length) promos = r.rows;
    } catch { /* fallback to memory promos */ }
  }
  if (promos.length === 0) {
    promos = (dataStore.getMemoryStore().promocoes || []).filter((p) => p.active);
  }
  let bestPercent = 0;
  for (const p of promos) {
    const minDep = Number(p.min_deposit || 0);
    const pct = Number(p.bonus_percent || 0);
    if (pct > bestPercent && val >= minDep) {
      bestPercent = pct;
    }
  }
  return bestPercent > 0 ? round2(val * (bestPercent / 100)) : 0;
}

async function confirmPixCharge(externalOrChargeId) {
  const mem = dataStore.getMemoryStore();
  const charge = mem.pixCharges.find((c) => c.id === externalOrChargeId || c.externalId === externalOrChargeId);

  if (charge) {
    if (charge.status === 'PAID') {
      return { credited: false, alreadyProcessed: true, charge };
    }
    charge.status = 'PAID';
    charge.paidAt = new Date().toISOString();
    const pendingTx = mem.transacoes.find((t) => t.stripe_payment_intent_id === charge.externalId);
    if (pendingTx) pendingTx.status = 'confirmado';

    await dataStore.pgQuery(
      `UPDATE public.pix_charges SET status = 'PAID', paid_at = NOW() WHERE id::text = $1 OR external_id = $2`,
      [charge.id, charge.externalId]
    );
    await dataStore.pgQuery(
      `UPDATE public.transacoes SET status = 'confirmado', updated_at = NOW() WHERE stripe_payment_intent_id = $1 AND status = 'pendente'`,
      [charge.externalId]
    );

    let bal = await adjustBalance(charge.user_id, {
      balanceType: 'SALDO',
      delta: charge.amount,
      txType: 'deposito',
      description: `PIX confirmado (${charge.externalId})`,
      idempotencyKey: `pix_${charge.externalId}`
    });
    const bonusAmt = await resolveDepositBonusAmount(charge.amount);
    if (bonusAmt > 0) {
      bal = await adjustBalance(charge.user_id, {
        balanceType: 'BONUS',
        delta: bonusAmt,
        txType: 'bonus',
        description: `Bônus Recarga PIX (${charge.externalId})`,
        idempotencyKey: `pix_bonus_${charge.externalId}`
      });
    }
    return { credited: true, alreadyProcessed: false, charge, bonusCredited: bonusAmt, balances: bal };
  }

  if (dataStore.isPgActive()) {
    const r = await dataStore.pool.query('SELECT * FROM public.pix_charges WHERE id::text = $1 OR external_id = $1 LIMIT 1', [externalOrChargeId]);
    if (r.rows.length > 0) {
      const row = r.rows[0];
      if (row.status === 'PAID') return { credited: false, alreadyProcessed: true, charge: row };
      await dataStore.pool.query("UPDATE public.pix_charges SET status = 'PAID', paid_at = NOW() WHERE id = $1", [row.id]);
      const depVal = Number(row.amount);
      let bal = await adjustBalance(row.user_id, {
        balanceType: 'SALDO',
        delta: depVal,
        txType: 'deposito',
        description: `PIX confirmado (${row.external_id})`,
        idempotencyKey: `pix_${row.external_id}`
      });
      const bonusAmt = await resolveDepositBonusAmount(depVal);
      if (bonusAmt > 0) {
        bal = await adjustBalance(row.user_id, {
          balanceType: 'BONUS',
          delta: bonusAmt,
          txType: 'bonus',
          description: `Bônus Recarga PIX (${row.external_id})`,
          idempotencyKey: `pix_bonus_${row.external_id}`
        });
      }
      return { credited: true, alreadyProcessed: false, charge: row, bonusCredited: bonusAmt, balances: bal };
    }
  }

  return { credited: false, notFound: true };
}

async function requestWithdraw(userId, { amount, pixKey, pixType = 'CPF' }) {
  const limits = await getTenantLimits();
  const val = round2(amount);
  if (!val || val < limits.limit_withdraw_min) {
    throw Object.assign(new Error(`Saque mínimo é R$ ${limits.limit_withdraw_min.toFixed(2)}.`), { statusCode: 400 });
  }
  if (val > limits.limit_withdraw_max) {
    throw Object.assign(new Error(`Saque máximo é R$ ${limits.limit_withdraw_max.toFixed(2)}.`), { statusCode: 400 });
  }
  if (!pixKey) {
    throw Object.assign(new Error('Chave PIX obrigatória.'), { statusCode: 400 });
  }

  const mem = dataStore.getMemoryStore();
  const today = new Date().toISOString().slice(0, 10);
  let todayCount = 0;
  let todayTotal = 0;
  const pgToday = await dataStore.pgQuery(
    `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(valor), 0)::numeric AS total
     FROM public.transacoes
     WHERE user_id = $1 AND tipo = 'saque' AND created_at::date = $2::date AND status <> 'cancelado'`,
    [userId, today]
  );
  if (pgToday?.rows?.[0]) {
    todayCount = Number(pgToday.rows[0].cnt || 0);
    todayTotal = Number(pgToday.rows[0].total || 0);
  } else {
    const todayWithdraws = mem.transacoes.filter(
      (t) => t.user_id === userId && t.tipo === 'saque' && String(t.created_at).startsWith(today) && t.status !== 'cancelado'
    );
    todayCount = todayWithdraws.length;
    todayTotal = todayWithdraws.reduce((sum, t) => sum + Number(t.valor || 0), 0);
  }
  if (todayCount >= limits.limit_qtd_withdraw_daily) {
    throw Object.assign(new Error(`Limite diário de ${limits.limit_qtd_withdraw_daily} saques atingido.`), { statusCode: 400 });
  }
  if (todayTotal + val > limits.limit_withdraw_daily) {
    throw Object.assign(new Error(`Limite diário de R$ ${limits.limit_withdraw_daily.toFixed(2)} atingido.`), { statusCode: 400 });
  }

  const fee = round2(val * (limits.cashout_tax || 0));
  const totalDebit = round2(val + fee);

  await adjustBalance(userId, {
    balanceType: 'SALDO',
    delta: -totalDebit,
    txType: 'saque',
    description: `Saque PIX (${pixType}: ${pixKey})`,
    metadata: { pixKey, pixType, fee }
  });

  const withdrawRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    amount: val,
    fee,
    pixKey,
    pixType,
    status: 'PENDING',
    createdAt: new Date().toISOString()
  };
  mem.withdrawRequests.unshift(withdrawRecord);
  return withdrawRecord;
}

module.exports = {
  round2,
  getStripeClient,
  getTenantLimits,
  getBalances,
  adjustBalance,
  debitForWager,
  convertPremioToSaldo,
  createPixCharge,
  confirmPixCharge,
  requestWithdraw
};
