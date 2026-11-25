const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');

const WEEKDAYS_PT = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];

function buildBetDates(category = '') {
  const isFederal = String(category).toUpperCase() === 'FEDERAL';
  const out = [];
  const base = new Date();
  for (let i = 0; i < 14 && out.length < 7; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const dow = d.getDay();
    if (isFederal && dow !== 3 && dow !== 6 && dow !== 0) continue; // Wed / Sat / Sun Federal schedule
    const raw = d.toISOString().slice(0, 10);
    out.push({
      day: String(d.getDate()).padStart(2, '0'),
      raw,
      weekName: i === 0 ? 'HOJE' : WEEKDAYS_PT[dow]
    });
  }
  return out;
}

function buildReportDates() {
  const out = [];
  const base = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(base.getTime() - i * 86400000);
    const raw = d.toISOString().slice(0, 10);
    const [y, m, day] = raw.split('-');
    out.push({ raw, formated: `${day}/${m}/${y}` });
  }
  return out;
}

function dateMatch(isoStr, dateFilter) {
  if (!dateFilter) return true;
  return String(isoStr || '').slice(0, 10) === String(dateFilter).slice(0, 10);
}

router.get('/dates/bet', (_req, res) => res.json(buildBetDates()));
router.get('/dates/bet/:category', (req, res) => res.json(buildBetDates(req.params.category)));
router.get('/dates/report', (_req, res) => res.json(buildReportDates()));

router.get('/relatorios/saldo', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : new Date().toISOString().slice(0, 10);
  const mem = dataStore.getMemoryStore();
  const uid = req.user.id;
  const user = await dataStore.findUserById(uid);

  const pgAgg = await dataStore.pgQuery(
    `SELECT
      COALESCE((SELECT SUM(total_valor) FROM public.fazendinha_apostas WHERE user_id = $1 AND execution_at = $2::date), 0) AS fazendinha,
      COALESCE((SELECT SUM(price) FROM public.rifa_tickets WHERE user_id = $1 AND created_at::date = $2::date), 0) AS rifinha,
      COALESCE((SELECT SUM(valor) FROM public.apostas WHERE user_id = $1 AND COALESCE(is_canceled, FALSE) = FALSE AND COALESCE(execution_date, data_sorteio, data_aposta::date) = $2::date), 0) AS vendas,
      COALESCE((SELECT SUM(stake) FROM public.roletinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date), 0) AS roleta,
      COALESCE((SELECT SUM(prize_amount) FROM public.roletinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date), 0) AS premio_roleta,
      COALESCE((SELECT SUM(unit_price) FROM public.raspadinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date), 0) AS scratch,
      COALESCE((SELECT SUM(prize_amount) FROM public.raspadinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date), 0) AS premio_scratch,
      COALESCE((SELECT SUM(stake) FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'casino' AND created_at::date = $2::date), 0) AS cassino,
      COALESCE((SELECT SUM(stake) FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'showball' AND created_at::date = $2::date), 0) AS showball,
      COALESCE((SELECT SUM(valor) FROM public.transacoes WHERE user_id = $1 AND tipo = 'deposito' AND status = 'concluido' AND created_at::date = $2::date), 0) AS mandou,
      COALESCE((SELECT SUM(valor) FROM public.transacoes WHERE user_id = $1 AND tipo = 'saque' AND created_at::date = $2::date), 0) AS sacou,
      COALESCE((SELECT SUM(valor) FROM public.transacoes WHERE user_id = $1 AND tipo = 'estorno' AND created_at::date = $2::date), 0) AS estornos`,
    [uid, dataFilter]
  );

  if (pgAgg?.rows?.[0] && !dataStore.isPoolPatched()) {
    const r = pgAgg.rows[0];
    const saldoFim = walletService.round2(Number(user?.saldo || 0));
    return res.json({
      data: dataFilter,
      fazendinha: walletService.round2(r.fazendinha),
      rifinha: walletService.round2(r.rifinha),
      comissao: 0,
      vendas: walletService.round2(r.vendas),
      roleta: walletService.round2(r.roleta),
      premio_roleta: walletService.round2(r.premio_roleta),
      scratch: walletService.round2(r.scratch),
      premio_scratch: walletService.round2(r.premio_scratch),
      cassino: walletService.round2(r.cassino),
      showball: walletService.round2(r.showball),
      cre_bonus: Number(user?.saldo_bonus || 0),
      deb_bonus: 0,
      estornos: walletService.round2(r.estornos),
      mandou: walletService.round2(r.mandou),
      sacou: walletService.round2(r.sacou),
      saldo_inicio_dia: saldoFim,
      saldo_fim_dia: saldoFim,
      haver: Number(user?.saldo_premio || 0)
    });
  }

  const fazendinha = mem.fazendinhaApostas
    .filter((f) => f.user_id === uid && dateMatch(f.executionAt || f.createdAt, dataFilter))
    .reduce((s, f) => s + Number(f.totalValor || 0), 0);

  const rifinha = mem.rifaTickets
    .filter((t) => t.user_id === uid && dateMatch(t.createdAt, dataFilter))
    .reduce((s, t) => s + Number(t.price || 0), 0);

  const vendas = mem.apostas
    .filter((a) => a.user_id === uid && !a.isCanceled && dateMatch(a.executionDate || a.createdAt, dataFilter))
    .reduce((s, a) => s + Number(a.totalAmount || 0), 0);

  const roletaList = mem.roletinhaJogadas.filter((r) => r.user_id === uid && dateMatch(r.createdAt, dataFilter));
  const roleta = roletaList.reduce((s, r) => s + Number(r.stake || 0), 0);
  const premio_roleta = roletaList.reduce((s, r) => s + Number(r.prize || 0), 0);

  const scratchList = mem.raspadinhaJogadas.filter((r) => r.user_id === uid && dateMatch(r.createdAt, dataFilter));
  const scratch = scratchList.reduce((s, r) => s + Number(r.unitPrice || 1), 0);
  const premio_scratch = scratchList.reduce((s, r) => s + Number(r.prize || 0), 0);

  const cassinoRounds = mem.casinoRounds.filter((r) => r.user_id === uid && r.gameType === 'casino' && dateMatch(r.createdAt, dataFilter));
  const cassino = cassinoRounds.reduce((s, r) => s + Number(r.stake || 0), 0);

  const showballRounds = mem.casinoRounds.filter((r) => r.user_id === uid && r.gameType === 'showball' && dateMatch(r.createdAt, dataFilter));
  const showball = showballRounds.reduce((s, r) => s + Number(r.stake || 0), 0);

  const mandou = mem.transacoes
    .filter((t) => t.user_id === uid && t.tipo === 'deposito' && t.status === 'confirmado' && dateMatch(t.created_at, dataFilter))
    .reduce((s, t) => s + Number(t.valor || 0), 0);

  const sacou = mem.transacoes
    .filter((t) => t.user_id === uid && t.tipo === 'saque' && dateMatch(t.created_at, dataFilter))
    .reduce((s, t) => s + Number(t.valor || 0), 0);

  const estornos = mem.transacoes
    .filter((t) => t.user_id === uid && t.tipo === 'estorno' && dateMatch(t.created_at, dataFilter))
    .reduce((s, t) => s + Number(t.valor || 0), 0);

  const saldoFim = walletService.round2(Number(user?.saldo || 0));

  res.json({
    data: dataFilter,
    fazendinha: walletService.round2(fazendinha),
    rifinha: walletService.round2(rifinha),
    comissao: 0,
    vendas: walletService.round2(vendas),
    roleta: walletService.round2(roleta),
    premio_roleta: walletService.round2(premio_roleta),
    scratch: walletService.round2(scratch),
    premio_scratch: walletService.round2(premio_scratch),
    cassino: walletService.round2(cassino),
    showball: walletService.round2(showball),
    cre_bonus: Number(user?.saldo_bonus || 0),
    deb_bonus: 0,
    estornos: walletService.round2(estornos),
    mandou: walletService.round2(mandou),
    sacou: walletService.round2(sacou),
    saldo_inicio_dia: saldoFim,
    saldo_fim_dia: saldoFim,
    haver: Number(user?.saldo_premio || 0)
  });
});

async function listUserPulesReport(req, res) {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.apostas WHERE user_id = $1 AND COALESCE(execution_date, data_sorteio, data_aposta::date) = $2::date ORDER BY data_aposta DESC LIMIT 100`
      : `SELECT * FROM public.apostas WHERE user_id = $1 ORDER BY data_aposta DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  return res.json(
    mem.apostas.filter((a) => a.user_id === req.user.id && dateMatch(a.executionDate || a.createdAt, dataFilter))
  );
}

router.get('/relatorios/movimento', authMiddleware, listUserPulesReport);
router.get('/relatorios/pules', authMiddleware, listUserPulesReport);

router.get('/relatorios/fazendinha', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT fa.*, fp.title, fp.type, fp.price, fp.award
         FROM public.fazendinha_apostas fa
         JOIN public.fazendinha_pools fp ON fp.id_farm = fa.id_farm
         WHERE fa.user_id = $1 AND fa.execution_at = $2::date
         ORDER BY fa.created_at DESC LIMIT 100`
      : `SELECT fa.*, fp.title, fp.type, fp.price, fp.award
         FROM public.fazendinha_apostas fa
         JOIN public.fazendinha_pools fp ON fp.id_farm = fa.id_farm
         WHERE fa.user_id = $1
         ORDER BY fa.created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(
    mem.fazendinhaApostas.filter((f) => f.user_id === req.user.id && dateMatch(f.executionAt || f.createdAt, dataFilter))
  );
});

router.get('/relatorios/rifinha', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.rifa_tickets WHERE user_id = $1 AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.rifa_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(
    mem.rifaTickets.filter((t) => t.user_id === req.user.id && dateMatch(t.createdAt, dataFilter))
  );
});

router.get('/relatorios/esportes', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'sportsbook' AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'sportsbook' ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(
    mem.casinoRounds.filter((r) => r.user_id === req.user.id && r.gameType === 'sportsbook' && dateMatch(r.createdAt, dataFilter))
  );
});

router.get('/relatorios/premiadas', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const puleService = require('../services/puleService');
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.apostas WHERE user_id = $1 AND status IN ('premiada', 'ganhou') AND COALESCE(execution_date, data_sorteio, data_aposta::date) = $2::date ORDER BY data_aposta DESC LIMIT 100`
      : `SELECT * FROM public.apostas WHERE user_id = $1 AND status IN ('premiada', 'ganhou') ORDER BY data_aposta DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );

  const mem = dataStore.getMemoryStore();
  const formatPremiada = (p) => ({
    ...p,
    lottery: p.horarioNome || p.lotteries?.[0]?.title || p.game || 'LOTERIAS',
    idPuleLottery: p.lotteries?.[0]?.idPuleLottery || p.codigoPule,
    values: (p.items || [])
      .filter((it) => it.won || Number(it.award) > 0 || p.premio > 0)
      .map((it) => ({
        modality: it.modalidadeNome || it.modalidade,
        prediction: it.palpite,
        colocation: it.colocacaoNome || it.colocacao,
        price: Number(it.valorUnitario || p.valor || 0),
        award: Number(it.award || p.premio || 0),
        winningNumber: it.winningNumber || p.numeroGanhador || null
      }))
  });

  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((r) => formatPremiada(puleService.mapApostaRowToPule(r))));
  }
  const memList = mem.apostas.filter(
    (a) => a.user_id === req.user.id && (a.status === 'premiada' || a.status === 'ganhou') && dateMatch(a.executionDate || a.createdAt, dataFilter)
  );
  const fazWinners = mem.fazendinhaApostas
    .filter((f) => f.user_id === req.user.id && f.status === 'premiada' && dateMatch(f.executionAt || f.createdAt, dataFilter))
    .map((f) => ({
      id: f.id,
      idPule: f.id,
      codigoPule: String(f.id || '').slice(0, 8).toUpperCase(),
      codigo: String(f.id || '').slice(0, 8).toUpperCase(),
      tipo: 'fazendinha',
      game: 'FAZENDINHA',
      descricao: `FAZENDINHA ${f.type} · ${f.title}`,
      horarioNome: f.title,
      palpites: f.palpites || [],
      valor: Number(f.totalValor || 0),
      totalAmount: Number(f.totalValor || 0),
      premio: Number(f.premioGanho || 0),
      awardedAmount: Number(f.premioGanho || 0),
      numeroGanhador: f.numeroGanhador || null,
      winningNumber: f.numeroGanhador || null,
      status: 'premiada',
      data: f.executionAt || f.createdAt,
      lottery: f.title || 'FAZENDINHA',
      values: [
        {
          modality: `FAZENDINHA ${f.type}`,
          prediction: (f.palpites || []).join(', '),
          colocation: '1º PRÊMIO',
          price: Number(f.totalValor || 0),
          award: Number(f.premioGanho || 0),
          winningNumber: f.numeroGanhador || null
        }
      ]
    }));
  const rifaWinners = (mem.rifaTickets || [])
    .filter((t) => t.user_id === req.user.id && t.status === 'WON' && dateMatch(t.createdAt, dataFilter))
    .map((t) => {
      const raf = (mem.rifas || []).find((r) => r.raffleId === t.raffleId);
      const awardVal = Number(raf?.awardValue || 0);
      const winQuota = `#${String(raf?.winningQuota ?? t.ticketNumber).padStart(4, '0')}`;
      return {
        id: t.id,
        idPule: t.id,
        codigoPule: t.formattedNumber || String(t.ticketNumber).padStart(4, '0'),
        codigo: t.formattedNumber || String(t.ticketNumber).padStart(4, '0'),
        tipo: 'rifinha',
        game: 'RIFINHA',
        descricao: raf?.title || 'RIFINHA PREMIADA',
        horarioNome: raf?.title || 'RIFINHA',
        palpites: [`#${t.formattedNumber || t.ticketNumber}`],
        valor: Number(raf?.price || 0),
        totalAmount: Number(raf?.price || 0),
        premio: awardVal,
        awardedAmount: awardVal,
        numeroGanhador: winQuota,
        winningNumber: winQuota,
        status: 'premiada',
        data: t.createdAt,
        lottery: raf?.title || 'RIFINHA',
        values: [
          {
            modality: 'RIFINHA',
            prediction: `#${t.formattedNumber || t.ticketNumber}`,
            colocation: 'COTA ÚNICA',
            price: Number(raf?.price || 0),
            award: awardVal,
            winningNumber: winQuota
          }
        ]
      };
    });
  res.json([...memList.map(formatPremiada), ...fazWinners, ...rifaWinners]);
});

router.get('/relatorios/raspadinha', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.raspadinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.raspadinha_jogadas WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.raspadinhaJogadas.filter((r) => r.user_id === req.user.id && dateMatch(r.createdAt, dataFilter)));
});

router.get('/relatorios/roletinha', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.roletinha_jogadas WHERE user_id = $1 AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.roletinha_jogadas WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.roletinhaJogadas.filter((r) => r.user_id === req.user.id && dateMatch(r.createdAt, dataFilter)));
});

router.get('/relatorios/cassino', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'casino' AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'casino' ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.casinoRounds.filter((r) => r.user_id === req.user.id && r.gameType === 'casino' && dateMatch(r.createdAt, dataFilter)));
});

router.get('/relatorios/cassino/totais', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT COUNT(*)::int AS rounds, COALESCE(SUM(stake), 0)::numeric AS apostado, COALESCE(SUM(payout), 0)::numeric AS premio
         FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'casino' AND created_at::date = $2::date`
      : `SELECT COUNT(*)::int AS rounds, COALESCE(SUM(stake), 0)::numeric AS apostado, COALESCE(SUM(payout), 0)::numeric AS premio
         FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'casino'`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows?.[0] && !dataStore.isPoolPatched()) {
    const totalApostado = walletService.round2(pgRes.rows[0].apostado);
    const totalPremio = walletService.round2(pgRes.rows[0].premio);
    return res.json({ rounds: Number(pgRes.rows[0].rounds), totalApostado, totalPremio, net: walletService.round2(totalPremio - totalApostado) });
  }
  const mem = dataStore.getMemoryStore();
  const rounds = mem.casinoRounds.filter((r) => r.user_id === req.user.id && r.gameType === 'casino' && dateMatch(r.createdAt, dataFilter));
  const totalApostado = walletService.round2(rounds.reduce((s, r) => s + Number(r.stake || 0), 0));
  const totalPremio = walletService.round2(rounds.reduce((s, r) => s + Number(r.payout || 0), 0));
  res.json({ rounds: rounds.length, totalApostado, totalPremio, net: walletService.round2(totalPremio - totalApostado) });
});

router.get('/relatorios/showball', authMiddleware, async (req, res) => {
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'showball' AND created_at::date = $2::date ORDER BY created_at DESC LIMIT 100`
      : `SELECT * FROM public.casino_rounds WHERE user_id = $1 AND game_type = 'showball' ORDER BY created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.casinoRounds.filter((r) => r.user_id === req.user.id && r.gameType === 'showball' && dateMatch(r.createdAt, dataFilter)));
});

module.exports = router;
