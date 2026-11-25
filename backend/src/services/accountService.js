const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dataStore = require('./dataStore');
const walletService = require('./walletService');
const { getJwtSecret } = require('../utils/jwtConfig');

function computeAge(birthDateStr) {
  const nasc = new Date(birthDateStr);
  if (Number.isNaN(nasc.getTime())) return -1;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  if (
    hoje.getMonth() < nasc.getMonth() ||
    (hoje.getMonth() === nasc.getMonth() && hoje.getDate() < nasc.getDate())
  ) {
    idade--;
  }
  return idade;
}

function issueTokensForUser(user) {
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '7d' });
  const refreshToken = crypto.randomBytes(32).toString('hex');
  const mem = dataStore.getMemoryStore();
  const expiresAt = Date.now() + 30 * 86400000;
  mem.refreshTokens.push({
    userId: user.id,
    token: refreshToken,
    expiresAt,
    revoked: false
  });
  dataStore.pgQuery(
    `INSERT INTO public.auth_refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [user.id, crypto.createHash('sha256').update(refreshToken).digest('hex'), new Date(expiresAt).toISOString()]
  ).catch(() => {});
  return { token, refreshToken };
}

async function registerUser({ nome, cpf, whatsapp, dataNascimento, senha, slugFriend, email }) {
  if (!nome || !cpf || !senha || !dataNascimento) {
    throw Object.assign(new Error('Preencha todos os campos.'), { statusCode: 400 });
  }
  const cpfClean = String(cpf).replace(/\D/g, '');
  if (cpfClean.length !== 11 && cpfClean.length !== 14) {
    throw Object.assign(new Error('CPF ou CNPJ inválido.'), { statusCode: 400 });
  }
  if (String(senha).length < 6) {
    throw Object.assign(new Error('A senha precisa ter no mínimo 6 dígitos.'), { statusCode: 400 });
  }
  if (computeAge(dataNascimento) < 18) {
    throw Object.assign(new Error('Você precisa ter 18 anos ou mais.'), { statusCode: 400 });
  }

  const mem = dataStore.getMemoryStore();
  let referredBy = null;
  if (slugFriend) {
    const slugUpper = String(slugFriend).toUpperCase();
    const pgRef = await dataStore.pgQuery(
      'SELECT id FROM public.users WHERE slug_friend = $1 OR codigo = $1 LIMIT 1',
      [slugUpper]
    );
    if (pgRef?.rows?.[0]?.id) {
      referredBy = pgRef.rows[0].id;
    } else {
      const referrer = mem.users.find((u) => u.slug_friend === slugUpper || u.codigo === slugUpper);
      if (referrer) referredBy = referrer.id;
    }
  }

  try {
    const user = await dataStore.createUser({
      nome,
      cpf: cpfClean,
      whatsapp,
      dataNascimento,
      senha,
      referredBy,
      email
    });
    const tokens = issueTokensForUser(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        idUnit: user.idUnit,
        nome: user.nome,
        cpf: user.cpf,
        unidade: user.unidade,
        codigo: user.codigo,
        slug_friend: user.slug_friend,
        saldo: user.saldo
      }
    };
  } catch (err) {
    if (err.code === '23505') {
      throw Object.assign(new Error('CPF já cadastrado.'), { statusCode: 409 });
    }
    throw err;
  }
}

async function loginUser({ identifier, password }) {
  if (!identifier || !password) {
    throw Object.assign(new Error('CPF e senha obrigatórios.'), { statusCode: 400 });
  }
  const user = await dataStore.findUserByIdentifier(identifier);
  if (!user) {
    throw Object.assign(new Error('CPF ou senha incorretos.'), { statusCode: 401 });
  }
  const ok = await bcrypt.compare(password, user.senha_hash);
  if (!ok) {
    throw Object.assign(new Error('CPF ou senha incorretos.'), { statusCode: 401 });
  }
  const tokens = issueTokensForUser(user);
  return {
    ...tokens,
    user: {
      id: user.id,
      idUnit: user.idUnit,
      nome: user.nome,
      cpf: user.cpf,
      unidade: user.unidade,
      codigo: user.codigo,
      slug_friend: user.slug_friend,
      saldo: user.saldo,
      mustResetPassword: user.must_reset_password
    }
  };
}

async function rotateRefreshToken(refreshToken) {
  if (!refreshToken) {
    throw Object.assign(new Error('Refresh token inválido ou expirado.'), { statusCode: 401 });
  }
  const mem = dataStore.getMemoryStore();
  const tokenHash = crypto.createHash('sha256').update(String(refreshToken)).digest('hex');
  const entry = mem.refreshTokens.find((r) => r.token === refreshToken && !r.revoked && r.expiresAt > Date.now());
  let targetUserId = entry?.userId || null;

  if (entry) {
    entry.revoked = true;
    await dataStore.pgQuery(
      `UPDATE public.auth_refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1`,
      [tokenHash]
    );
  } else {
    const pgTok = await dataStore.pgQuery(
      `SELECT id, user_id FROM public.auth_refresh_tokens
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1`,
      [tokenHash]
    );
    if (pgTok?.rows?.[0]) {
      targetUserId = pgTok.rows[0].user_id;
      await dataStore.pgQuery(
        `UPDATE public.auth_refresh_tokens SET revoked_at = NOW() WHERE id = $1`,
        [pgTok.rows[0].id]
      );
    }
  }

  if (!targetUserId) {
    throw Object.assign(new Error('Refresh token inválido ou expirado.'), { statusCode: 401 });
  }
  const user = await dataStore.findUserById(targetUserId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  return issueTokensForUser(user);
}

async function changePassword(userId, { currentPassword, newPassword }) {
  if (!newPassword || String(newPassword).length < 6) {
    throw Object.assign(new Error('Nova senha precisa ter no mínimo 6 caracteres.'), { statusCode: 400 });
  }
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  if (currentPassword) {
    const ok = await bcrypt.compare(currentPassword, user.senha_hash);
    if (!ok) throw Object.assign(new Error('Senha atual incorreta.'), { statusCode: 401 });
  }
  const nextHash = await bcrypt.hash(newPassword, 10);
  user.senha_hash = nextHash;
  user.must_reset_password = false;
  const memUser = dataStore.getMemoryStore().users.find((u) => u.id === userId);
  if (memUser) {
    memUser.senha_hash = nextHash;
    memUser.must_reset_password = false;
  }
  await dataStore.pgQuery(
    `UPDATE public.users SET senha_hash = $2, must_reset_password = FALSE, updated_at = NOW() WHERE id = $1`,
    [userId, nextHash]
  );
  return { ok: true, message: 'Senha alterada com sucesso.' };
}

async function buildUnitAuthResponse(userId) {
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  const mem = dataStore.getMemoryStore();
  const bal = await walletService.getBalances(userId);
  return {
    data: {
      idUnit: user.idUnit,
      slugFriend: user.slug_friend || user.codigo,
      milharGift: user.milhar_gift_balance || 1,
      enablePixType: 1,
      fullName: user.nome,
      email: user.email,
      phone: user.whatsapp,
      identifier: user.cpf,
      requiresProfileCompletion: user.kyc_status !== 'validated',
      kycStatus: user.kyc_status,
      collector: mem.tenantBase.collector,
      base: mem.tenantBase
    },
    balances: bal.formatted
  };
}

async function requestEmailVerification(userId, email) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error('E-mail inválido.'), { statusCode: 400 });
  }
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const pendingEmail = email.toLowerCase();
  user.email_pendente = pendingEmail;
  const mem = dataStore.getMemoryStore();
  const memUser = mem.users.find((u) => u.id === userId);
  if (memUser) memUser.email_pendente = pendingEmail;

  const verifId = crypto.randomUUID();
  const expiresAt = Date.now() + 15 * 60 * 1000;
  mem.emailVerifications.unshift({
    id: verifId,
    userId,
    email: pendingEmail,
    code,
    expiresAt,
    confirmedAt: null
  });
  await dataStore.pgQuery(
    `INSERT INTO public.email_verifications (id, user_id, email, token_code, expires_at) VALUES ($1, $2, $3, $4, $5)`,
    [verifId, userId, pendingEmail, code, new Date(expiresAt).toISOString()]
  );
  await dataStore.pgQuery(
    `UPDATE public.users SET email_pendente = $2, updated_at = NOW() WHERE id = $1`,
    [userId, pendingEmail]
  );
  return { ok: true, emailPendente: pendingEmail, code, message: 'Código de verificação gerado.' };
}

async function confirmEmailVerification(userId, tokenCode) {
  const mem = dataStore.getMemoryStore();
  const codeStr = String(tokenCode || '').trim();
  let rec = mem.emailVerifications.find(
    (v) => v.userId === userId && v.code === codeStr && !v.confirmedAt && v.expiresAt > Date.now()
  );
  if (!rec) {
    const pgRec = await dataStore.pgQuery(
      `SELECT id, email FROM public.email_verifications
       WHERE user_id = $1 AND token_code = $2 AND confirmed_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [userId, codeStr]
    );
    if (pgRec?.rows?.[0]) {
      rec = { id: pgRec.rows[0].id, email: pgRec.rows[0].email };
    }
  }
  if (!rec) {
    throw Object.assign(new Error('Código de verificação inválido ou expirado.'), { statusCode: 400 });
  }
  const confirmedAt = new Date().toISOString();
  rec.confirmedAt = confirmedAt;
  const memUser = mem.users.find((u) => u.id === userId);
  if (memUser) {
    memUser.email = rec.email;
    memUser.email_confirmado = true;
    memUser.email_pendente = null;
  }
  await dataStore.pgQuery(`UPDATE public.email_verifications SET confirmed_at = $2 WHERE id = $1`, [rec.id, confirmedAt]);
  await dataStore.pgQuery(`UPDATE public.users SET email = $2, email_confirmado = TRUE, email_pendente = NULL, updated_at = NOW() WHERE id = $1`, [userId, rec.email]);
  return {
    confirmado: true,
    emailConfirmado: rec.email,
    confirmadoEm: confirmedAt,
    exigidoParaSaque: true
  };
}

async function validateKyc(userId, { cpf, birthDate, phone }) {
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });
  if (birthDate && computeAge(birthDate) < 18) {
    throw Object.assign(new Error('Idade mínima para validação KYC é 18 anos.'), { statusCode: 400 });
  }
  const cpfClean = String(cpf || user.cpf).replace(/\D/g, '');
  if (cpfClean.length !== 11 && cpfClean.length !== 14) {
    throw Object.assign(new Error('CPF/CNPJ inválido para KYC.'), { statusCode: 400 });
  }
  user.kyc_status = 'validated';
  user.kyc_validated_at = new Date().toISOString();
  if (phone) user.whatsapp = phone;
  const kycId = crypto.randomUUID();
  const mem = dataStore.getMemoryStore();
  const memUser = mem.users.find((u) => u.id === userId);
  if (memUser) {
    memUser.kyc_status = 'validated';
    memUser.kyc_validated_at = user.kyc_validated_at;
    if (phone) memUser.whatsapp = phone;
  }
  mem.kycValidations.unshift({
    id: kycId,
    userId,
    cpf: cpfClean,
    birthDate: birthDate || user.data_nascimento,
    phone: user.whatsapp,
    status: 'validated',
    validatedAt: user.kyc_validated_at
  });
  await dataStore.pgQuery(
    `INSERT INTO public.kyc_validations (id, user_id, cpf, birth_date, phone, status, validated_at) VALUES ($1, $2, $3, $4, $5, 'validated', $6)`,
    [kycId, userId, cpfClean, birthDate || user.data_nascimento, user.whatsapp, user.kyc_validated_at]
  );
  await dataStore.pgQuery(
    `UPDATE public.users SET kyc_status = 'validated', kyc_validated_at = $2, whatsapp = $3 WHERE id = $1`,
    [userId, user.kyc_validated_at, user.whatsapp]
  );
  return { status: 'validated', validatedAt: user.kyc_validated_at, requiresProfileCompletion: false };
}

module.exports = {
  registerUser,
  loginUser,
  rotateRefreshToken,
  changePassword,
  buildUnitAuthResponse,
  requestEmailVerification,
  confirmEmailVerification,
  validateKyc
};
