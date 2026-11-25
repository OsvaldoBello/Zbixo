const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const accountService = require('../services/accountService');

// GET /api/users/me
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await dataStore.findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
    res.json({
      id: user.id,
      idUnit: user.idUnit,
      nome: user.nome,
      cpf: user.cpf,
      unidade: user.unidade,
      codigo: user.codigo,
      slug_friend: user.slug_friend,
      email: user.email,
      email_confirmado: user.email_confirmado,
      kyc_status: user.kyc_status,
      saldo: user.saldo,
      saldo_premio: user.saldo_premio,
      saldo_bonus: user.saldo_bonus
    });
  } catch {
    res.status(500).json({ error: 'Erro interno.' });
  }
});

router.get('/unit-auth', authMiddleware, async (req, res) => {
  try {
    const payload = await accountService.buildUnitAuthResponse(req.user.id);
    res.json(payload);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, message: err.message });
  }
});

router.get('/pix', authMiddleware, async (req, res) => {
  const user = await dataStore.findUserById(req.user.id);
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json({
    unitId: user.idUnit,
    baseId: 8,
    phone: user.whatsapp,
    email: user.email,
    random: user.pix_key
  });
});

router.get('/email', authMiddleware, async (req, res) => {
  const user = await dataStore.findUserById(req.user.id);
  if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });
  res.json({
    confirmado: Boolean(user.email_confirmado),
    emailConfirmado: user.email_confirmado ? user.email : null,
    emailPendente: user.email_pendente,
    exigidoParaSaque: true
  });
});

router.post('/email/verificacao', authMiddleware, async (req, res) => {
  try {
    const r = await accountService.requestEmailVerification(req.user.id, req.body?.email);
    res.json(r);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

router.post('/email/confirmacao', authMiddleware, async (req, res) => {
  try {
    const r = await accountService.confirmEmailVerification(req.user.id, req.body?.token || req.body?.code);
    res.json(r);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

router.post('/kyc/contact-check', authMiddleware, async (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  if (phone.length < 10) return res.status(400).json({ valid: false, message: 'Telefone inválido.' });
  res.json({ valid: true, phone });
});

router.post('/kyc/validate', authMiddleware, async (req, res) => {
  try {
    const r = await accountService.validateKyc(req.user.id, req.body || {});
    res.json(r);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

router.get('/friends', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const friends = mem.users
    .filter((u) => u.referred_by === req.user.id)
    .map((u) => ({
      idUnit: u.idUnit,
      fullName: u.nome,
      createdAt: u.created_at,
      active: u.ativo
    }));
  res.json(friends);
});

module.exports = router;
