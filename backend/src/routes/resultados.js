const router = require('express').Router();
const crypto = require('node:crypto');
const pool = require('../db');
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const settlementService = require('../services/settlementService');
const drawSchedulerService = require('../services/drawSchedulerService');
const realtimeEventBus = require('../services/realtimeEventBus');
const realtimeSyncService = require('../services/realtimeSyncService');
const caixaApiService = require('../services/caixaApiService');
const { LOTERIAS_SEED, HORARIOS_SEED } = require('../seed');

const BICHOS_NOMES = [
  'Avestruz', 'Águia', 'Burro', 'Borboleta', 'Cachorro',
  'Cabra', 'Carneiro', 'Camelo', 'Cobra', 'Coelho',
  'Cavalo', 'Elefante', 'Galo', 'Gato', 'Jacaré',
  'Leão', 'Macaco', 'Porco', 'Pavão', 'Peru',
  'Touro', 'Tigre', 'Urso', 'Veado', 'Vaca'
];

function grupoFromMilhar(milhar) {
  const dez = parseInt(String(milhar).slice(-2), 10);
  if (Number.isNaN(dez)) return null;
  const g = dez === 0 ? 25 : Math.ceil(dez / 4);
  return {
    grupo: String(g).padStart(2, '0'),
    bicho: BICHOS_NOMES[g - 1] || ''
  };
}

function buildSampleResultados(dateISO) {
  const baseDate = dateISO || new Date().toISOString().slice(0, 10);
  const builds = [
    {
      id: `sample-ptrio-14-${baseDate}`,
      loteria: 'rio_federal',
      horario_codigo: 'lt_ptrio_14',
      horarioNome: 'PT RIO 14HS',
      data: baseDate,
      hora: '14:20',
      milhares: ['4512', '8934', '1276', '3091', '7745']
    },
    {
      id: `sample-nacional-21-${baseDate}`,
      loteria: 'nacional',
      horario_codigo: 'lt_nacional_21',
      horarioNome: 'LT NACIONAL 21HS',
      data: baseDate,
      hora: '21:00',
      milhares: ['1904', '6328', '5580', '9113', '2467']
    },
    {
      id: `sample-look-21-${baseDate}`,
      loteria: 'look',
      horario_codigo: 'lt_look_21',
      horarioNome: 'LT LOOK 21HS',
      data: baseDate,
      hora: '21:20',
      milhares: ['8239', '0451', '3672', '7188', '5900']
    }
  ];

  return builds.map((b) => {
    const premios = settlementService.expandTo10Prizes(b.milhares);
    const first = premios[0];
    return {
      id: b.id,
      loteria: b.loteria,
      horario_codigo: b.horario_codigo,
      horarioNome: b.horarioNome,
      data: b.data,
      hora: b.hora,
      premios,
      numeros: premios.map((p) => p.milhar),
      grupos: premios.map((p) => ({ grupo: p.grupo, bicho: p.bicho })),
      numero_ganhador: `${first.milhar} (G.${first.grupo} ${first.bicho})`
    };
  });
}

function normalizeDateFilter(input) {
  if (!input) return null;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

function isPlaceholderDatabaseUrl() {
  const url = process.env.DATABASE_URL || '';
  return (
    pool.isConfigured === false ||
    !url ||
    url.includes('@host:') ||
    url.includes('[YOUR-PASSWORD]') ||
    process.env.ZBIXO_OFFLINE === 'true'
  );
}

async function safeQuery(sql, params = []) {
  const isMocked = Boolean(pool.query?.mock || (pool._nativeQuery && pool.query !== pool._nativeQuery));
  if (!isMocked && (isPlaceholderDatabaseUrl() || (process.env.NODE_ENV === 'test' && process.env.ZBIXO_TEST_PG !== '1'))) {
    return null;
  }
  try {
    return await Promise.race([
      pool.query(sql, params),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB_TIMEOUT')), 2500))
    ]);
  } catch (_err) {
    return null;
  }
}

function toIsoDateStr(val) {
  if (!val) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(val);
  }
  const s = String(val).trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(parsed);
  }
  return s.slice(0, 10);
}

function enrichResultRow(row) {
  const premios = settlementService.expandTo10Prizes(row.premios || row.numeros || []);
  const first = premios[0];
  const dezenas = row.dezenas_sorteadas || null;
  const numeroGanhador = row.numero_ganhador || (
    Array.isArray(dezenas) && dezenas.length > 0
      ? dezenas.join('-')
      : (first ? `${first.milhar} (G.${first.grupo} ${first.bicho})` : null)
  );
  const lotSlug = String(row.loteria || '').toLowerCase();
  const dataIso = toIsoDateStr(row.data);
  const dataProxIso = row.data_proximo_concurso ? toIsoDateStr(row.data_proximo_concurso) : null;
  const loteriaNome = row.loteriaNome || LOTERIAS_SEED.find((l) => l.slug === lotSlug)?.nome || lotSlug.toUpperCase();
  const horarioNome = row.horarioNome
    || HORARIOS_SEED.find((h) => h.codigo === row.horario_codigo)?.nome
    || (row.concurso && lotSlug === 'rio_federal' ? `FEDERAL #${row.concurso}` : null)
    || (row.concurso && lotSlug === 'quininha' ? `QUINA CEF (QUININHA) #${row.concurso}` : null)
    || (row.concurso && lotSlug === 'seninha' ? `MEGA-SENA CEF (SENINHA) #${row.concurso}` : null)
    || (row.concurso && lotSlug === 'lotinha' ? `LOTOFÁCIL CEF (LOTINHA) #${row.concurso}` : null)
    || `${loteriaNome} ${row.hora || ''}`.trim();

  return {
    ...row,
    data: dataIso,
    loteriaNome,
    horarioNome,
    fonte: row.fonte || 'simulador',
    concurso: row.concurso || null,
    proximo_concurso: row.proximo_concurso || null,
    data_proximo_concurso: dataProxIso,
    valor_estimado_proximo: row.valor_estimado_proximo || null,
    verificado_em: row.verificado_em || row.created_at || null,
    premios,
    numeros: premios.map((p) => p.milhar),
    grupos: premios.map((p) => ({ grupo: p.grupo, bicho: p.bicho })),
    numero_ganhador: numeroGanhador
  };
}

// GET /api/resultados/stream — Server-Sent Events em tempo real
router.get('/stream', (req, res) => {
  realtimeEventBus.registerSseClient(req, res);
});

// GET /api/resultados/caixa — snapshot ao vivo das 4 modalidades da Caixa
router.get('/caixa', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === '1' || req.query.force === 'true';
    const isTestDisabled = process.env.NODE_ENV === 'test' && process.env.ZBIXO_LIVE_FEEDS !== 'true';
    if (isTestDisabled) {
      const memCaixa = (dataStore.getMemoryStore().resultados || []).filter((r) =>
        ['rio_federal', 'quininha', 'seninha', 'lotinha'].includes(String(r.loteria || '').toLowerCase())
      );
      return res.json({ source: 'memory', items: memCaixa, errors: [] });
    }
    const data = await caixaApiService.fetchAllCaixaModalities({ forceRefresh });
    return res.json({ source: 'caixa_live', ...data });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao consultar Caixa.' });
  }
});

let lastManualSyncAt = 0;

// POST /api/resultados/sync — sincronização imediata de Caixa, Jogo do Bicho e Esportes
router.post('/sync', async (req, res) => {
  try {
    const { data, force = false } = req.body || {};
    const dataISO = data ? normalizeDateFilter(data) : drawSchedulerService.getTodayIso();
    if (data && !dataISO) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }
    const now = Date.now();
    if (!force && now - lastManualSyncAt < 10000 && process.env.NODE_ENV !== 'test') {
      return res.json({
        ok: true,
        cached: true,
        realtime: realtimeSyncService.getRealtimeStatus()
      });
    }
    lastManualSyncAt = now;
    const out = await realtimeSyncService.runFullRealtimeSync({
      dateISO: dataISO,
      forceRefresh: Boolean(force),
      settle: true
    });
    return res.json(out);
  } catch (err) {
    console.error('Erro em POST /api/resultados/sync:', err);
    return res.status(500).json({ error: err.message || 'Erro ao sincronizar resultados ao vivo.' });
  }
});

// GET /api/resultados?data=YYYY-MM-DD&loteria=...&fonte=real
router.get('/', async (req, res) => {
  try {
    const dataFiltro = normalizeDateFilter(req.query.data);
    const loteriaFiltro = req.query.loteria ? String(req.query.loteria).trim().toLowerCase() : null;
    const horarioFiltro = req.query.horario ? String(req.query.horario).trim() : null;
    const onlyReal = String(req.query.fonte || '').toLowerCase() === 'real';

    if (req.query.data && !dataFiltro) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }

    const effectiveDate = dataFiltro || drawSchedulerService.getTodayIso();
    if (process.env.NODE_ENV !== 'test') {
      await drawSchedulerService.ensureDailyResultsPopulated(effectiveDate);
    }

    const clauses = [];
    const params = [];
    if (dataFiltro) {
      params.push(dataFiltro);
      clauses.push(`data = $${params.length}`);
    }
    if (loteriaFiltro) {
      params.push(loteriaFiltro);
      clauses.push(`LOWER(loteria) = $${params.length}`);
    }
    if (horarioFiltro) {
      params.push(horarioFiltro);
      clauses.push(`horario_codigo = $${params.length}`);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const dbRes = await safeQuery(
      `SELECT * FROM resultados ${where} ORDER BY data DESC, hora DESC LIMIT 100`,
      params
    );

    const memResults = (dataStore.getMemoryStore().resultados || []).filter((r) => {
      if (dataFiltro && toIsoDateStr(r.data) !== dataFiltro) return false;
      if (loteriaFiltro && String(r.loteria || '').toLowerCase() !== loteriaFiltro) return false;
      if (horarioFiltro && r.horario_codigo !== horarioFiltro) return false;
      if (onlyReal && !realtimeSyncService.isRealSource(r.fonte)) return false;
      return true;
    });

    if (dbRes && Array.isArray(dbRes.rows) && dbRes.rows.length > 0) {
      const makeDedupKey = (r) => `${toIsoDateStr(r.data)}:${String(r.loteria || '').toLowerCase()}:${r.horario_codigo || r.hora}`;
      const seen = new Set(dbRes.rows.map(makeDedupKey));
      const extraMem = memResults.filter((m) => !seen.has(makeDedupKey(m)));
      let combined = [...extraMem, ...dbRes.rows].map(enrichResultRow);
      if (onlyReal) combined = combined.filter((r) => realtimeSyncService.isRealSource(r.fonte));
      return res.json({
        source: 'db',
        scheduler: drawSchedulerService.getSchedulerStatus(),
        realtime: realtimeSyncService.getRealtimeStatus(),
        filtros: { data: dataFiltro, loteria: loteriaFiltro, horario: horarioFiltro },
        resultados: combined
      });
    }

    let fallback = memResults.length > 0 ? [...memResults] : (onlyReal ? [] : [...buildSampleResultados(dataFiltro)]);
    if (loteriaFiltro) {
      fallback = fallback.filter((r) => String(r.loteria || '').toLowerCase() === loteriaFiltro);
    }
    if (horarioFiltro) {
      fallback = fallback.filter((r) => r.horario_codigo === horarioFiltro);
    }

    return res.json({
      source: memResults.length > 0 ? 'live_schedule' : 'fallback',
      scheduler: drawSchedulerService.getSchedulerStatus(),
      realtime: realtimeSyncService.getRealtimeStatus(),
      filtros: { data: dataFiltro, loteria: loteriaFiltro, horario: horarioFiltro },
      resultados: fallback.map(enrichResultRow)
    });
  } catch (err) {
    console.error('Erro em GET /api/resultados:', err);
    return res.status(500).json({ error: 'Erro ao consultar resultados.' });
  }
});

// GET /api/resultados/status — status do agendador periódico e feeds em tempo real
router.get('/status', (_req, res) => {
  return res.json({
    ...drawSchedulerService.getSchedulerStatus(),
    realtime: realtimeSyncService.getRealtimeStatus()
  });
});

async function ingestAndSettleResult(payload = {}) {
  const { loteria, horario_codigo, horarioCodigo, data, hora, premios, numeros, grupos, dezenasSorteio, dezenas_sorteadas } = payload;
  const dataISO = normalizeDateFilter(data);
  const horarioCode = horario_codigo || horarioCodigo || null;
  const dezList = dezenasSorteio || dezenas_sorteadas || null;

  if (!loteria || !dataISO || (!Array.isArray(numeros) && !Array.isArray(premios))) {
    throw Object.assign(new Error('Informe loteria, data (YYYY-MM-DD) e numeros/premios.'), { statusCode: 400 });
  }

  const rawList = Array.isArray(numeros)
    ? numeros
    : premios.map((p) => (typeof p === 'object' ? (p.milhar || p.numero) : String(p)));
  const computedPremios = settlementService.expandTo10Prizes(rawList);
  const computedNumeros = computedPremios.map((p) => p.milhar);
  const computedGrupos = Array.isArray(grupos)
    ? grupos
    : computedPremios.map((p) => ({ grupo: p.grupo, bicho: p.bicho }));
  const first = computedPremios[0];
  const numeroGanhador = Array.isArray(dezList) && dezList.length > 0
    ? dezList.join('-')
    : (first ? `${first.milhar} (G.${first.grupo} ${first.bicho})` : null);

  let savedRow = null;
  if (!isPlaceholderDatabaseUrl() && dataStore.isPgActive()) {
    try {
      const result = await pool.query(
        `INSERT INTO public.resultados (loteria, horario_codigo, data, hora, premios, numeros, grupos)
         VALUES ($1, $2, $3::date, $4, $5::jsonb, $6::jsonb, $7::jsonb)
         ON CONFLICT (loteria, data, hora) DO UPDATE SET
           horario_codigo = COALESCE(EXCLUDED.horario_codigo, public.resultados.horario_codigo),
           premios = EXCLUDED.premios,
           numeros = EXCLUDED.numeros,
           grupos = EXCLUDED.grupos
         RETURNING *`,
        [
          String(loteria).toLowerCase(),
          horarioCode,
          dataISO,
          hora || '00:00',
          JSON.stringify(computedPremios),
          JSON.stringify(computedNumeros),
          JSON.stringify(computedGrupos)
        ]
      );
      savedRow = result?.rows?.[0] || null;
    } catch { /* fallback to memory */ }
  }

  if (!savedRow) {
    savedRow = {
      id: crypto.randomUUID(),
      loteria: String(loteria).toLowerCase(),
      horario_codigo: horarioCode,
      data: dataISO,
      hora: hora || null,
      premios: computedPremios,
      numeros: computedNumeros,
      grupos: computedGrupos,
      dezenas_sorteadas: dezList,
      numero_ganhador: numeroGanhador,
      created_at: new Date().toISOString()
    };
  } else {
    savedRow = { ...savedRow, dezenas_sorteadas: dezList, numero_ganhador: numeroGanhador };
  }
  dataStore.getMemoryStore().resultados.unshift(savedRow);

  const settlement = await settlementService.settleLotteryDraw({
    loteria,
    horarioCodigo: horarioCode,
    data: dataISO,
    premios: computedPremios,
    dezenasSorteio: dezList
  });

  return { resultado: savedRow, settlement };
}

// POST /api/resultados — cadastrar resultado de sorteio + apuração automática de pules
router.post('/', authMiddleware, async (req, res) => {
  try {
    const out = await ingestAndSettleResult(req.body || {});
    return res.status(201).json({ ok: true, ...out });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Erro ao cadastrar resultado:', err);
    return res.status(500).json({ error: 'Erro ao cadastrar resultado.' });
  }
});

// POST /api/resultados/simular-ciclo — dispara ciclo imediato de extração e liquidação de apostas pendentes
router.post('/simular-ciclo', authMiddleware, async (req, res) => {
  try {
    const { data, loteria, horarioCodigo, modo = 'auto' } = req.body || {};
    const dataISO = data ? normalizeDateFilter(data) : null;
    const out = await drawSchedulerService.runPeriodicDrawCycle({
      forcePendingBets: true,
      targetDate: dataISO,
      loteria: loteria || null,
      horarioCodigo: horarioCodigo || null,
      modo: modo === 'forcar_vitoria' ? 'forcar_vitoria' : 'auto'
    });
    return res.status(200).json(out);
  } catch (err) {
    console.error('Erro em POST /api/resultados/simular-ciclo:', err);
    return res.status(500).json({ error: 'Erro ao executar ciclo de sorteios.' });
  }
});

// POST /api/resultados/batch — ingestão em lote de resultados + liquidação automática
router.post('/batch', authMiddleware, async (req, res) => {
  const list = Array.isArray(req.body?.results) ? req.body.results : [];
  if (list.length === 0) {
    return res.status(400).json({ error: 'Informe um array results com ao menos um sorteio.' });
  }
  try {
    const processed = [];
    for (const item of list) {
      processed.push(await ingestAndSettleResult(item));
    }
    return res.status(201).json({ ok: true, count: processed.length, processed });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || 'Erro no processamento em lote.' });
  }
});

router.ingestAndSettleResult = ingestAndSettleResult;
module.exports = router;
