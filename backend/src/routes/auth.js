const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const accountService = require('../services/accountService');

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { nome, fullName, cpf, identifier, whatsapp, phone, dataNascimento, birthDate, senha, password, slugFriend, email } = req.body || {};
  try {
    const result = await accountService.registerUser({
      nome: nome || fullName,
      cpf: cpf || identifier,
      whatsapp: whatsapp || phone,
      dataNascimento: dataNascimento || birthDate,
      senha: senha || password,
      slugFriend,
      email
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, message: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { cpf, identifier, senha, password } = req.body || {};
  try {
    const result = await accountService.loginUser({
      identifier: cpf || identifier,
      password: senha || password
    });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message, message: err.message });
  }
});

// POST /api/auth/refresh-token
router.post('/refresh-token', async (req, res) => {
  try {
    const result = await accountService.rotateRefreshToken(req.body?.refreshToken);
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 401).json({ error: err.message, message: err.message });
  }
});

// POST /api/auth/password
router.post('/password', authMiddleware, async (req, res) => {
  try {
    const result = await accountService.changePassword(req.user.id, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message, message: err.message });
  }
});

// POST /api/auth/recover-password
router.post('/recover-password', async (req, res) => {
  const { identifier, cpf } = req.body || {};
  if (!(identifier || cpf)) return res.status(400).json({ error: 'CPF/CNPJ obrigatório.' });
  res.json({ ok: true, message: 'Instruções de recuperação enviadas caso o cadastro exista.' });
});

module.exports = router;
