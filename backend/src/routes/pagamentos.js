const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');

// GET /api/pagamentos/minimum & /recharge/minimum
router.get('/minimum', async (_req, res) => {
  const limits = await walletService.getTenantLimits();
  res.json({ minimum: limits.minimum_recharge || 1 });
});

// POST /api/pagamentos/deposito — gerar QR Code PIX (Stripe ou Sandbox ZBIXO)
router.post('/deposito', authMiddleware, async (req, res) => {
  const { valor, amount, account = 'JB' } = req.body || {};
  const numericAmount = Number(amount ?? valor);
  try {
    const charge = await walletService.createPixCharge(req.user.id, numericAmount, account);
    res.json({
      id: charge.id,
      paymentIntentId: charge.externalId,
      externalId: charge.externalId,
      qrCode: charge.qrCode,
      copiaCola: charge.copiaCola,
      valor: charge.amount,
      amount: charge.amount,
      status: charge.status,
      expiresAt: charge.expiresAt,
      expiracao: charge.expiresAt
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, message: err.message });
  }
});

// POST /api/pagamentos/sandbox-confirm — confirmar PIX em ambiente local/sandbox
router.post('/sandbox-confirm', (req, res, next) => {
  if (process.env.NODE_ENV === 'production' && process.env.ZBIXO_PIX_SANDBOX !== '1') {
    return res.status(403).json({
      error: 'Confirmação sandbox desabilitada em ambiente de produção.',
      message: 'Confirmação sandbox desabilitada em ambiente de produção.'
    });
  }
  return next();
}, authMiddleware, async (req, res) => {
  const { chargeId, externalId } = req.body || {};
  const target = chargeId || externalId;
  if (!target) return res.status(400).json({ error: 'chargeId ou externalId obrigatório.' });
  try {
    const result = await walletService.confirmPixCharge(target);
    if (result.notFound) return res.status(404).json({ error: 'Cobrança PIX não encontrada.' });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

// POST /api/pagamentos/balance-change — converter PREMIO -> SALDO
router.post('/balance-change', authMiddleware, async (req, res) => {
  const { jb, amount, valor } = req.body || {};
  const numericAmount = Number(jb ?? amount ?? valor);
  try {
    const balances = await walletService.convertPremioToSaldo(req.user.id, numericAmount);
    res.json({ ok: true, balances, jb: numericAmount });
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

// POST /api/pagamentos/saque — solicitar saque
router.post('/saque', authMiddleware, async (req, res) => {
  const { valor, amount, chavePix, pixKey, tipoChave, pixType } = req.body || {};
  try {
    const record = await walletService.requestWithdraw(req.user.id, {
      amount: Number(amount ?? valor),
      pixKey: pixKey || chavePix,
      pixType: pixType || tipoChave || 'CPF'
    });
    res.json({ ok: true, ...record, mensagem: 'Saque solicitado com sucesso! Processamento em até 24h.' });
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

// GET /api/pagamentos/saques
router.get('/saques', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const list = mem.withdrawRequests.filter((w) => w.user_id === req.user.id);
  res.json(list);
});

// GET /api/pagamentos/transacoes — histórico de transações do usuário
router.get('/transacoes', authMiddleware, async (req, res) => {
  try {
    if (dataStore.isPgActive()) {
      try {
        const result = await dataStore.pool.query(
          'SELECT id, tipo, valor, taxa, status, descricao, balance_type, created_at FROM public.transacoes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
          [req.user.id]
        );
        return res.json(result.rows);
      } catch { /* fallback to memory */ }
    }
    const mem = dataStore.getMemoryStore();
    res.json(mem.transacoes.filter((t) => t.user_id === req.user.id).slice(0, 50));
  } catch {
    res.status(500).json({ error: 'Erro ao buscar transações.' });
  }
});

module.exports = router;
