const crypto = require('node:crypto');
const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');

async function ensurePoolsForDate(dateStr) {
  const mem = dataStore.getMemoryStore();
  const cleanDate = String(dateStr || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const pgExisting = await dataStore.pgQuery(
    `SELECT * FROM public.fazendinha_pools WHERE execution_date = $1::date ORDER BY type, price DESC`,
    [cleanDate]
  );
  if (pgExisting?.rows?.length > 0) {
    const mapped = pgExisting.rows.map((r) => ({
      idFarm: r.id_farm,
      idLottery: Number(r.id_lottery) || 19,
      idBase: r.id_base || 8,
      price: Number(r.price),
      award: Number(r.award),
      title: r.title,
      type: r.type,
      executionAt: `${cleanDate}T${r.lock_time}:00.000Z`,
      executionDate: cleanDate,
      lock: r.lock_time,
      useds: Array.isArray(r.used_numbers) ? r.used_numbers : [],
      disabled: r.disabled ? 1 : 0
    }));
    for (const p of mapped) {
      if (!mem.fazendinhaPools.some((m) => m.idFarm === p.idFarm)) {
        mem.fazendinhaPools.push(p);
      }
    }
    return mapped;
  }

  let existing = mem.fazendinhaPools.filter((p) => p.executionDate === cleanDate);
  if (existing.length === 0) {
    const templates = [
      { idLottery: 19, price: 2, award: 1640, title: 'LT PT RIO 21HS', type: 'CENTENA', lock: '21:15' },
      { idLottery: 19, price: 1, award: 820, title: 'LT PT RIO 21HS', type: 'CENTENA', lock: '21:15' },
      { idLottery: 19, price: 10, award: 820, title: 'LT PT RIO 21HS', type: 'DEZENA', lock: '21:15' },
      { idLottery: 19, price: 2, award: 164, title: 'LT PT RIO 21HS', type: 'DEZENA', lock: '21:15' },
      { idLottery: 19, price: 1, award: 21, title: 'LT PT RIO 21HS', type: 'GRUPO', lock: '21:15' }
    ];
    existing = templates.map((t) => ({
      idFarm: crypto.randomUUID(),
      idBase: 8,
      ...t,
      executionAt: `${cleanDate}T${t.lock}:00.000Z`,
      executionDate: cleanDate,
      useds: [],
      disabled: 0
    }));
    mem.fazendinhaPools.push(...existing);
  }

  for (const p of existing) {
    await dataStore.pgQuery(
      `INSERT INTO public.fazendinha_pools (id_farm, id_lottery, id_base, title, type, price, award, lock_time, execution_date, used_numbers, disabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::jsonb, $11)
       ON CONFLICT (id_farm) DO NOTHING`,
      [p.idFarm, String(p.idLottery), p.idBase || 8, p.title, p.type, p.price, p.award, p.lock || '21:15', cleanDate, JSON.stringify(p.useds || []), Boolean(p.disabled)]
    );
  }
  return existing;
}

router.get('/farms/:date', async (req, res) => {
  const pools = await ensurePoolsForDate(req.params.date);
  const idFarm = req.query.idFarm ? String(req.query.idFarm) : null;
  const filtered = idFarm ? pools.filter((p) => p.idFarm === idFarm) : pools;
  const enriched = filtered.map((p) => {
    const cap = p.type === 'CENTENA' ? 1000 : p.type === 'DEZENA' ? 100 : 25;
    return {
      ...p,
      idFormatted: p.idFarm.slice(0, 8),
      percent: Math.round((p.useds.length / cap) * 100),
      isBetLockTimeOver: false,
      isTodayDisable: false
    };
  });
  res.json(enriched);
});

router.get('/farm', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const dataFilter = req.query.data ? String(req.query.data).slice(0, 10) : null;
  const pgRes = await dataStore.pgQuery(
    dataFilter
      ? `SELECT fa.*, fp.title, fp.type, fp.price, fp.award
         FROM public.fazendinha_apostas fa
         JOIN public.fazendinha_pools fp ON fp.id_farm = fa.id_farm
         WHERE fa.user_id = $1 AND fa.execution_at = $2::date
         ORDER BY fa.created_at DESC`
      : `SELECT fa.*, fp.title, fp.type, fp.price, fp.award
         FROM public.fazendinha_apostas fa
         JOIN public.fazendinha_pools fp ON fp.id_farm = fa.id_farm
         WHERE fa.user_id = $1
         ORDER BY fa.created_at DESC LIMIT 100`,
    dataFilter ? [req.user.id, dataFilter] : [req.user.id]
  );
  if (pgRes?.rows?.length > 0) {
    return res.json(pgRes.rows.map((r) => ({
      id: r.id,
      idFarm: r.id_farm,
      user_id: r.user_id,
      title: r.title,
      type: r.type,
      price: Number(r.price),
      award: Number(r.award),
      palpites: r.palpites,
      totalValor: Number(r.total_valor),
      status: r.status,
      premioGanho: Number(r.premio_ganho),
      executionAt: String(r.execution_at).slice(0, 10),
      createdAt: r.created_at
    })));
  }
  const list = mem.fazendinhaApostas.filter(
    (b) => b.user_id === req.user.id && (!dataFilter || b.executionAt === dataFilter)
  );
  res.json(list);
});

router.get('/farm/:id', authMiddleware, (req, res) => {
  const mem = dataStore.getMemoryStore();
  const bet = mem.fazendinhaApostas.find((b) => b.id === req.params.id && b.user_id === req.user.id);
  if (!bet) return res.status(404).json({ message: 'Fazendinha não encontrada.' });
  res.json(bet);
});

router.post('/farm', authMiddleware, async (req, res) => {
  const { idFarm, executionAt, palpites } = req.body || {};
  if (!idFarm || !Array.isArray(palpites) || palpites.length === 0) {
    return res.status(400).json({ message: 'Informe idFarm e ao menos um palpite.' });
  }

  const mem = dataStore.getMemoryStore();
  const poolObj = mem.fazendinhaPools.find((p) => p.idFarm === idFarm);
  if (!poolObj || poolObj.disabled) {
    return res.status(404).json({ message: 'Pool da Fazendinha não encontrado ou encerrado.' });
  }

  const padLen = poolObj.type === 'CENTENA' ? 3 : 2;
  const normalizedPicks = [...new Set(palpites.map((x) => String(x).trim().padStart(padLen, '0')))];
  if (normalizedPicks.length !== palpites.length) {
    return res.status(400).json({ message: 'Palpites duplicados na mesma compra.' });
  }

  const collisions = normalizedPicks.filter((p) => poolObj.useds.includes(p));
  if (collisions.length > 0) {
    return res.status(409).json({
      message: `Número(s) já adquirido(s) nesta Fazendinha: ${collisions.join(', ')}`,
      collisions
    });
  }

  const totalValor = walletService.round2(poolObj.price * normalizedPicks.length);
  try {
    await walletService.debitForWager(req.user.id, totalValor, {
      txType: 'aposta_fazendinha',
      description: `Fazendinha ${poolObj.title} (${poolObj.type})`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  poolObj.useds.push(...normalizedPicks);
  const record = {
    id: crypto.randomUUID(),
    idFarm: poolObj.idFarm,
    user_id: req.user.id,
    title: poolObj.title,
    type: poolObj.type,
    price: poolObj.price,
    award: poolObj.award,
    palpites: normalizedPicks,
    totalValor,
    status: 'ativa',
    premioGanho: 0,
    executionAt: String(executionAt || poolObj.executionDate).slice(0, 10),
    createdAt: new Date().toISOString()
  };
  mem.fazendinhaApostas.unshift(record);
  await dataStore.pgQuery(
    `INSERT INTO public.fazendinha_pools (id_farm, id_lottery, id_base, title, type, price, award, lock_time, execution_date, used_numbers, disabled)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::jsonb, $11)
     ON CONFLICT (id_farm) DO UPDATE SET used_numbers = EXCLUDED.used_numbers`,
    [poolObj.idFarm, String(poolObj.idLottery || 19), poolObj.idBase || 8, poolObj.title, poolObj.type, poolObj.price, poolObj.award, poolObj.lock || '21:15', poolObj.executionDate, JSON.stringify(poolObj.useds), Boolean(poolObj.disabled)]
  );
  await dataStore.pgQuery(
    `INSERT INTO public.fazendinha_apostas (id, id_farm, user_id, palpites, total_valor, status, execution_at)
     VALUES ($1, $2, $3, $4, $5, 'ativa', $6)`,
    [record.id, record.idFarm, req.user.id, JSON.stringify(normalizedPicks), totalValor, record.executionAt]
  );
  res.status(201).json(record);
});

module.exports = router;
