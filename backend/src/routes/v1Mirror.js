const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');
const accountService = require('../services/accountService');
const puleService = require('../services/puleService');
const tenantRoutes = require('./tenant');
const fazendinhaRoutes = require('./fazendinha');
const rifinhaRoutes = require('./rifinha');
const instantaneosRoutes = require('./instantaneos');
const cassinoRoutes = require('./cassino');
const relatoriosRoutes = require('./relatorios');
const jogosRoutes = require('./jogos');
const drawSchedulerService = require('../services/drawSchedulerService');
const caixaApiService = require('../services/caixaApiService');
const realtimeSyncService = require('../services/realtimeSyncService');
const { LOTERIAS_SEED, HORARIOS_SEED } = require('../seed');

// ==========================================
// 1. Auth, KYC, Email, Friends & Tenant Mirror
// ==========================================
router.post('/unit', async (req, res) => {
  const { fullName, nome, identifier, cpf, phone, whatsapp, birthDate, dataNascimento, password, senha, slugFriend, email } = req.body || {};
  try {
    const result = await accountService.registerUser({
      nome: fullName || nome,
      cpf: identifier || cpf,
      whatsapp: phone || whatsapp,
      dataNascimento: birthDate || dataNascimento,
      senha: password || senha,
      slugFriend,
      email
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.post('/unit-auth/login', async (req, res) => {
  const { identifier, cpf, password, senha } = req.body || {};
  try {
    const result = await accountService.loginUser({
      identifier: identifier || cpf,
      password: password || senha
    });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 401).json({ message: err.message, error: err.message });
  }
});

router.post('/unit-auth/refresh-token', async (req, res) => {
  try {
    const result = await accountService.rotateRefreshToken(req.body?.refreshToken);
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 401).json({ message: err.message, error: err.message });
  }
});

router.post('/unit-auth/password', authMiddleware, async (req, res) => {
  try {
    res.json(await accountService.changePassword(req.user.id, req.body || {}));
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.post('/unit-auth/recover-password', async (req, res) => {
  if (!(req.body?.identifier || req.body?.cpf)) {
    return res.status(400).json({ message: 'CPF/CNPJ obrigatório.' });
  }
  res.json({ ok: true, message: 'Solicitação de recuperação processada.' });
});

router.get('/unit-auth', authMiddleware, async (req, res) => {
  try {
    res.json(await accountService.buildUnitAuthResponse(req.user.id));
  } catch (err) {
    res.status(err.statusCode || 404).json({ message: err.message });
  }
});

router.get('/unit/pix', authMiddleware, async (req, res) => {
  const user = await dataStore.findUserById(req.user.id);
  if (!user) return res.status(404).json({ message: 'Usuário não encontrado.' });
  res.json({ unitId: user.idUnit, baseId: 8, phone: user.whatsapp, email: user.email, random: user.pix_key });
});

router.get('/unit/email', authMiddleware, async (req, res) => {
  const user = await dataStore.findUserById(req.user.id);
  if (!user) return res.status(404).json({ message: 'Usuário não encontrado.' });
  res.json({
    confirmado: Boolean(user.email_confirmado),
    emailConfirmado: user.email_confirmado ? user.email : null,
    emailPendente: user.email_pendente,
    exigidoParaSaque: true
  });
});

router.post('/unit/email/verificacao', authMiddleware, async (req, res) => {
  try {
    res.json(await accountService.requestEmailVerification(req.user.id, req.body?.email));
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message });
  }
});

router.post('/unit/email/confirmacao', authMiddleware, async (req, res) => {
  try {
    res.json(await accountService.confirmEmailVerification(req.user.id, req.body?.token || req.body?.code));
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message });
  }
});

router.post('/unit/kyc/contact-check', authMiddleware, async (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  if (phone.length < 10) return res.status(400).json({ valid: false, message: 'Telefone inválido.' });
  res.json({ valid: true, phone });
});

router.post('/unit/kyc/validate', authMiddleware, async (req, res) => {
  try {
    res.json(await accountService.validateKyc(req.user.id, req.body || {}));
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message });
  }
});

router.get('/friends', authMiddleware, async (req, res) => {
  const pgRes = await dataStore.pgQuery(
    `SELECT id, nome, created_at, ativo FROM public.users WHERE referred_by = $1 ORDER BY created_at DESC`,
    [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((u) => ({ idUnit: u.id, fullName: u.nome, createdAt: u.created_at, active: u.ativo })));
  }
  const mem = dataStore.getMemoryStore();
  res.json(
    mem.users
      .filter((u) => u.referred_by === req.user.id)
      .map((u) => ({ idUnit: u.idUnit, fullName: u.nome, createdAt: u.created_at, active: u.ativo }))
  );
});

router.get('/unit/promocoes/ofertas', async (_req, res) => {
  const pgRes = await dataStore.pgQuery(
    `SELECT id, title, description, bonus_percent, min_deposit, active, starts_at, ends_at
     FROM public.promocoes_ofertas
     WHERE active = TRUE
     ORDER BY created_at DESC`
  );
  if (pgRes?.rows?.length > 0 && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      bonus_percent: Number(p.bonus_percent || 0),
      min_deposit: Number(p.min_deposit || 0),
      active: Boolean(p.active)
    })));
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.promocoes.filter((p) => p.active));
});

router.use('/', tenantRoutes);

// ==========================================
// 2. Wallet & PIX Mirror
// ==========================================
router.get('/recharge/minimum', async (_req, res) => {
  const limits = await walletService.getTenantLimits();
  res.json({ minimum: limits.minimum_recharge || 1 });
});

router.post('/recharge', authMiddleware, async (req, res) => {
  const { amount, account = 'JB' } = req.body || {};
  try {
    const charge = await walletService.createPixCharge(req.user.id, Number(amount), account);
    res.json(charge);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.post('/balance/change', authMiddleware, async (req, res) => {
  const { jb } = req.body || {};
  try {
    const balances = await walletService.convertPremioToSaldo(req.user.id, Number(jb));
    res.json({ ok: true, balances, jb: Number(jb) });
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.get('/withdraw', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  res.json(mem.withdrawRequests.filter((w) => w.user_id === req.user.id));
});

router.post('/withdraw', authMiddleware, async (req, res) => {
  const { amount, pixKey, chavePix, pixType = 'CPF' } = req.body || {};
  try {
    const record = await walletService.requestWithdraw(req.user.id, {
      amount: Number(amount),
      pixKey: pixKey || chavePix,
      pixType
    });
    res.json(record);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

// ==========================================
// 3. Pules (/pule, /pule-out, /pules, /pules/cancel) & Random Prize
// ==========================================
router.post('/pule', authMiddleware, async (req, res) => {
  try {
    const pule = await puleService.createPule(req.user.id, req.body || {});
    res.status(201).json(pule);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.post('/pule-out', authMiddleware, async (req, res) => {
  try {
    const pule = await puleService.createPule(req.user.id, req.body || {});
    res.status(201).json(pule);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.get('/pules', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const dataFilter = req.query?.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.apostas WHERE user_id = $1 AND COALESCE(execution_date, data_sorteio, data_aposta::date) = $2::date ORDER BY data_aposta DESC LIMIT 100`
      : `SELECT * FROM public.apostas WHERE user_id = $1 ORDER BY data_aposta DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((r) => puleService.mapApostaRowToPule(r)));
  }
  const list = mem.apostas.filter(
    (a) => a.user_id === req.user.id && (!dataFilter || a.executionDate === dataFilter)
  );
  res.json(list);
});

router.get('/pules/:idPule', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const idParam = String(req.params.idPule || '');
  const pgRes = await dataStore.pgQuery(
    `SELECT * FROM public.apostas
     WHERE user_id = $1 AND (id::text = $2 OR codigo_pule::text = $2 OR codigo = $2)
     LIMIT 1`,
    [req.user.id, idParam]
  );
  if (pgRes?.rows?.[0]) {
    return res.json(puleService.mapApostaRowToPule(pgRes.rows[0]));
  }
  const pule = mem.apostas.find(
    (a) => a.user_id === req.user.id && (a.idPule === idParam || String(a.codigoPule) === idParam)
  );
  if (!pule) return res.status(404).json({ message: 'Pule não encontrada.' });
  res.json(pule);
});

router.post('/pules/cancel', authMiddleware, async (req, res) => {
  try {
    const outcome = await puleService.cancelPule(req.user.id, req.body || {});
    res.json(outcome);
  } catch (err) {
    res.status(err.statusCode || 400).json({ message: err.message, error: err.message });
  }
});

router.get('/random-prize', (_req, res) => {
  const mem = dataStore.getMemoryStore();
  const latest = mem.milharBrindeSorteios[0] || { winner: 'Unidade: 1031441', prize: 1000, data: {} };
  res.json(latest);
});

// ==========================================
// 4. Fazendinha, Rifinha, Raspadinha, Roletinha, Cassino & Relatórios
// ==========================================
router.use('/', fazendinhaRoutes);
router.use('/', rifinhaRoutes);
router.use('/', instantaneosRoutes);
router.use('/', cassinoRoutes);
router.use('/', relatoriosRoutes);

// ==========================================
// 5. Core Loterias Simulator & Catalog Mirror
// ==========================================
router.post('/simulator', async (req, res) => {
  const { amount = 1, name = 'MILHAR', colocation = '1 PRÊMIO' } = req.body || {};
  try {
    const calc = await jogosRoutes.checkBetEngine({
      modalidade: String(name),
      colocacao: String(colocation),
      palpites: [String(name).toUpperCase().includes('CENTENA') ? '123' : String(name).toUpperCase().includes('DEZENA') ? '12' : String(name).toUpperCase().includes('GRUPO') ? '01' : '1234'],
      valor: Number(amount) || 1,
      modo: 'cada'
    });
    if (!calc.valid) return res.status(400).json({ message: calc.error });
    res.json({ cotation: calc.cotacaoEfetiva, award: calc.premioEstimado });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/payment-table', async (_req, res) => {
  const catalog = await jogosRoutes.loadCatalogData();
  res.json({ table: { idPaymentTable: 12, idBase: 8, name: 'ON-LINE' }, cotations: catalog.modalidades });
});

router.get('/modalities', async (_req, res) => {
  const catalog = await jogosRoutes.loadCatalogData();
  res.json(catalog.modalidades);
});

router.get('/lotteries/:game', async (req, res) => {
  const game = String(req.params.game || '').toUpperCase();
  if (['QUININHA', 'SENINHA', 'LOTINHA'].includes(game) && process.env.NODE_ENV !== 'test') {
    try {
      const cef = await caixaApiService.getUpcomingCefDraws(game.toLowerCase());
      return res.json([
        {
          idCategory: game === 'QUININHA' ? 101 : game === 'SENINHA' ? 102 : 103,
          title: game,
          lotteries: cef.draws.map((d, idx) => ({
            idLottery: idx + 1,
            code: d.id,
            title: d.nome,
            concurso: d.concurso,
            executionDate: d.data,
            betLockTime: `${d.fechamento || '19:00'}:00`,
            fonte: d.fonte,
            selected: idx === 0
          }))
        }
      ]);
    } catch { /* fallback to standard catalog */ }
  }
  const catalog = await jogosRoutes.loadCatalogData();
  res.json(catalog.loterias);
});

router.get('/lotteries/:game/:date', async (_req, res) => {
  const catalog = await jogosRoutes.loadCatalogData();
  res.json(catalog.loterias);
});

router.get('/horoscope/:sign', (req, res) => {
  const mem = dataStore.getMemoryStore();
  const signKey = String(req.params.sign || '').toLowerCase();
  const found = mem.horoscopos[signKey];
  if (!found) return res.status(404).json({ message: 'Signo não encontrado.' });
  res.json(found);
});

// ==========================================
// 6. Resultados Mirror (MegaBixo GET /resultados/LOTERIAS/:date & POST /resultados/lotteries)
// ==========================================
function buildResultadosCategoriesCatalog() {
  const categories = LOTERIAS_SEED.map((lot, catIdx) => {
    const horarios = HORARIOS_SEED
      .filter((h) => h.loteria_slug === lot.slug)
      .map((h, hIdx) => ({
        idLottery: (catIdx + 1) * 100 + (hIdx + 1),
        idCategory: catIdx + 1,
        code: h.codigo,
        title: h.nome,
        crazy: 0,
        betLockTime: `${h.hora_fechamento}:00`,
        drawTime: h.hora_sorteio,
        loteriaSlug: lot.slug,
        disabled: 0
      }));
    return {
      idCategory: catIdx + 1,
      title: lot.nome,
      slug: lot.slug,
      alert: '',
      order: lot.ordem || catIdx + 1,
      disabled: 0,
      lotteries: horarios
    };
  });

  // Extra categories present in MegaBixo results flow
  const extras = [
    { idCategory: 101, slug: 'quininha', title: 'QUININHA', code: 'QUININHA', lotTitle: 'QUINA CEF (QUININHA)', time: '20:00:00' },
    { idCategory: 102, slug: 'seninha', title: 'SENINHA', code: 'SENINHA', lotTitle: 'MEGA-SENA CEF (SENINHA)', time: '20:00:00' },
    { idCategory: 103, slug: 'lotinha', title: 'LOTINHA', code: 'LOTINHA', lotTitle: 'LOTOFÁCIL CEF (LOTINHA)', time: '20:00:00' },
    { idCategory: 104, slug: 'uruguaia', title: 'URUGUAIA', code: 'uruguaia', lotTitle: 'QUINIELA URUGUAY', time: '21:00:00' }
  ];
  for (const ex of extras) {
    categories.push({
      idCategory: ex.idCategory,
      title: ex.title,
      slug: ex.slug,
      alert: '',
      order: ex.idCategory,
      disabled: 0,
      lotteries: [
        {
          idLottery: ex.idCategory * 100 + 1,
          idCategory: ex.idCategory,
          code: ex.code,
          title: ex.lotTitle,
          crazy: 0,
          betLockTime: ex.time,
          drawTime: ex.time.slice(0, 5),
          loteriaSlug: ex.slug,
          disabled: 0
        }
      ]
    });
  }
  return categories;
}

router.get('/resultados/LOTERIAS/:date', (_req, res) => {
  res.json(buildResultadosCategoriesCatalog());
});

router.post('/resultados/lotteries', async (req, res) => {
  const dataISO = String(req.query.data || drawSchedulerService.getTodayIso()).slice(0, 10);
  const requestedIds = Array.isArray(req.body?.lotteries) ? req.body.lotteries : [];

  if (process.env.NODE_ENV !== 'test') {
    await drawSchedulerService.ensureDailyResultsPopulated(dataISO);
  }

  const catalog = buildResultadosCategoriesCatalog();
  const flatHorarios = catalog.flatMap((cat) =>
    cat.lotteries.map((l) => ({ ...l, categoryTitle: cat.title }))
  );
  const mem = dataStore.getMemoryStore();
  const dayResults = mem.resultados.filter((r) => String(r.data).slice(0, 10) === dataISO);

  const targets = requestedIds.length > 0
    ? requestedIds
        .map((id) => flatHorarios.find((h) => h.idLottery === Number(id) || h.code === String(id)))
        .filter(Boolean)
    : flatHorarios.slice(0, 6);

  const out = [];
  for (const target of targets) {
    let match = dayResults.find(
      (r) =>
        (r.horario_codigo && (r.horario_codigo === target.code || r.horario_codigo.startsWith(target.loteriaSlug))) ||
        String(r.loteria || '').toLowerCase() === target.loteriaSlug
    );

    if (!match && dataISO <= drawSchedulerService.getTodayIso() && !realtimeSyncService.isLiveFeedsEnabled()) {
      const cycle = await drawSchedulerService.publishDrawRecord({
        loteria: target.loteriaSlug,
        horarioCodigo: target.code,
        horarioNome: target.title,
        data: dataISO,
        hora: target.drawTime,
        milhares: [
          String((target.idLottery * 17 + 1234) % 10000).padStart(4, '0'),
          String((target.idLottery * 31 + 2345) % 10000).padStart(4, '0'),
          String((target.idLottery * 47 + 3456) % 10000).padStart(4, '0'),
          String((target.idLottery * 61 + 4567) % 10000).padStart(4, '0'),
          String((target.idLottery * 79 + 5678) % 10000).padStart(4, '0')
        ],
        settle: false
      });
      match = cycle.resultado;
    }

    if (match) {
      const extractions = Array.isArray(match.dezenas_sorteadas) && match.dezenas_sorteadas.length > 0
        ? match.dezenas_sorteadas.map((dez, idx) => ({
            extraction: `${idx + 1}º`,
            result: String(dez),
            group: null,
            animal: null
          }))
        : (match.premios || []).map((p) => ({
            extraction: `${p.premio}º`,
            result: p.milhar,
            group: p.grupo,
            animal: p.bicho
          }));

      out.push({
        lottery: {
          idLottery: target.idLottery,
          code: target.code,
          title: target.title,
          category: target.categoryTitle
        },
        data: {
          idExtraction: match.id,
          date: dataISO,
          hora: match.hora,
          numeroGanhador: match.numero_ganhador || extractions[0]?.result
        },
        extractions
      });
    }
  }

  res.json(out);
});

router.post('/resultados/auto-cycle', authMiddleware, async (req, res) => {
  try {
    const out = await drawSchedulerService.runPeriodicDrawCycle({
      forcePendingBets: true,
      targetDate: req.body?.data || null,
      loteria: req.body?.loteria || null,
      horarioCodigo: req.body?.horarioCodigo || null,
      modo: req.body?.modo === 'forcar_vitoria' ? 'forcar_vitoria' : 'auto'
    });
    res.json(out);
  } catch (err) {
    res.status(500).json({ message: err.message || 'Erro no ciclo automático.' });
  }
});

module.exports = router;
