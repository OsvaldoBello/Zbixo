const crypto = require('node:crypto');
const dataStore = require('./dataStore');
const walletService = require('./walletService');
const settlementService = require('./settlementService');
const realtimeEventBus = require('./realtimeEventBus');
const realtimeSyncService = require('./realtimeSyncService');
const caixaApiService = require('./caixaApiService');
const { LOTERIAS_SEED, HORARIOS_SEED } = require('../seed');

let schedulerTimer = null;
let realtimeSyncTimer = null;
let caixaBurstTimer = null;
let lastCycleInfo = {
  lastRunAt: null,
  drawsGenerated: 0,
  settledPules: 0,
  winners: 0,
  totalAwarded: 0
};

function getTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function getNowHHMM() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${hour}:${map.minute}`;
}

function deterministicMilhares(seedKey, count = 5) {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const list = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (i + 17), 16777619);
    const val = Math.abs(h) % 10000;
    list.push(String(val).padStart(4, '0'));
  }
  return list;
}

function randomMilhares(count = 5) {
  return Array.from({ length: count }, () => String(crypto.randomInt(0, 10000)).padStart(4, '0'));
}

function randomUniqueDezenas(count, maxNum) {
  const set = new Set();
  while (set.size < count) {
    set.add(String(crypto.randomInt(1, maxNum + 1)).padStart(2, '0'));
  }
  return [...set].sort();
}

function deterministicUniqueDezenas(seedKey, count, maxNum) {
  const baseMilhares = deterministicMilhares(seedKey, 5);
  return settlementService.deriveCefDrawnNumbers(baseMilhares, count, maxNum);
}

function buildWinningHintMilhares(aposta) {
  const firstItem = aposta?.items?.[0] || {};
  const mod = String(firstItem.modalidade || aposta?.modalidade || 'milhar').toLowerCase();
  const rawPalpite = String(firstItem.palpite || aposta?.palpites?.[0] || '1234').trim();
  const base = randomMilhares(5);

  if (mod.includes('milhar_ct') || mod.includes('milhar')) {
    const clean4 = rawPalpite.replace(/\D/g, '').slice(0, 4).padStart(4, '0');
    base[0] = clean4;
  } else if (mod.includes('centena_esq')) {
    const clean3 = rawPalpite.replace(/\D/g, '').slice(0, 3).padStart(3, '0');
    base[0] = `${clean3}${crypto.randomInt(0, 10)}`;
  } else if (mod.includes('centena')) {
    const clean3 = rawPalpite.replace(/\D/g, '').slice(0, 3).padStart(3, '0');
    base[0] = `${crypto.randomInt(0, 10)}${clean3}`;
  } else if (mod.includes('dezena_esq')) {
    const clean2 = rawPalpite.replace(/\D/g, '').slice(0, 2).padStart(2, '0');
    base[0] = `${clean2}${String(crypto.randomInt(0, 100)).padStart(2, '0')}`;
  } else if (mod.includes('dezena_meio')) {
    const clean2 = rawPalpite.replace(/\D/g, '').slice(0, 2).padStart(2, '0');
    base[0] = `${crypto.randomInt(0, 10)}${clean2}${crypto.randomInt(0, 10)}`;
  } else if (mod.includes('duque_dez') || mod.includes('terno_dez')) {
    const tokens = rawPalpite.split(/[\s,\-/;]+/).filter(Boolean).map((t) => t.padStart(2, '0'));
    tokens.slice(0, 3).forEach((t, idx) => {
      base[idx] = `${String(crypto.randomInt(10, 99))}${t}`;
    });
  } else if (mod.includes('dezena')) {
    const clean2 = rawPalpite.replace(/\D/g, '').slice(0, 2).padStart(2, '0');
    base[0] = `${String(crypto.randomInt(10, 99))}${clean2}`;
  } else if (mod.includes('unidade')) {
    const d = rawPalpite.replace(/\D/g, '').slice(-1) || '0';
    base[0] = `${String(crypto.randomInt(100, 999))}${d}`;
  } else if (mod.includes('duque_gp') || mod.includes('terno_gp') || mod.includes('quadra_gp') || mod.includes('quina_gp') || mod.includes('sena_gp') || mod.includes('passe')) {
    const tokens = rawPalpite.split(/[\s,\-/;]+/).filter(Boolean);
    tokens.slice(0, 5).forEach((gStr, idx) => {
      const g = Math.min(25, Math.max(1, parseInt(gStr, 10) || 1));
      const dez = g === 25 ? 0 : g * 4;
      base[idx] = `${String(crypto.randomInt(10, 99))}${String(dez).padStart(2, '0')}`;
    });
  } else if (mod.includes('grupo') || mod.includes('fazendinha')) {
    const g = Math.min(25, Math.max(1, parseInt(rawPalpite, 10) || 1));
    const dez = g === 25 ? 0 : g * 4;
    if (mod.includes('centena')) {
      base[0] = `${crypto.randomInt(0, 10)}${rawPalpite.padStart(3, '0').slice(-3)}`;
    } else if (mod.includes('dezena')) {
      base[0] = `${String(crypto.randomInt(10, 99))}${rawPalpite.padStart(2, '0').slice(-2)}`;
    } else {
      base[0] = `${String(crypto.randomInt(10, 99))}${String(dez).padStart(2, '0')}`;
    }
  }
  return base;
}

function buildWinningHintDezenas(aposta, count, maxNum) {
  const firstItem = aposta?.items?.[0] || {};
  const rawPalpite = String(firstItem.palpite || aposta?.palpites?.[0] || '');
  const tokens = rawPalpite.split(/[\s,\-/;]+/).map((t) => t.trim().padStart(2, '0')).filter(Boolean);
  const picked = new Set(tokens.slice(0, count));
  while (picked.size < count) {
    picked.add(String(crypto.randomInt(1, maxNum + 1)).padStart(2, '0'));
  }
  return [...picked].sort();
}

async function publishDrawRecord({
  loteria,
  horarioCodigo,
  horarioNome,
  data,
  hora,
  milhares,
  dezenasSorteio = null,
  fonte = 'simulador',
  concurso = null,
  proximoConcurso = null,
  dataProximoConcurso = null,
  valorEstimadoProximo = null,
  verificadoEm = new Date().toISOString(),
  settle = true,
  persistPg = true
}) {
  const mem = dataStore.getMemoryStore();
  const lotNorm = String(loteria || 'rio_federal').toLowerCase();
  const dataISO = String(data || getTodayIso()).slice(0, 10);
  const horaStr = String(hora || getNowHHMM()).slice(0, 5);
  const premios = settlementService.expandTo10Prizes(milhares);
  const numeros = premios.map((p) => p.milhar);
  const grupos = premios.map((p) => ({ grupo: p.grupo, bicho: p.bicho }));
  const first = premios[0] || { milhar: '0000', grupo: '01', bicho: 'Avestruz' };
  const numeroGanhador = Array.isArray(dezenasSorteio) && dezenasSorteio.length > 0
    ? dezenasSorteio.join('-')
    : `${first.milhar} (G.${first.grupo} ${first.bicho})`;

  const isCefSingleton = ['quininha', 'seninha', 'lotinha'].includes(lotNorm);
  const existingIdx = mem.resultados.findIndex((r) => {
    if (String(r.data).slice(0, 10) !== dataISO) return false;
    if (String(r.loteria || '').toLowerCase() !== lotNorm) return false;
    if (horarioCodigo && r.horario_codigo === horarioCodigo) return true;
    if (!horarioCodigo && r.hora === horaStr) return true;
    if (isCefSingleton) return true;
    return false;
  });

  const existing = existingIdx >= 0 ? mem.resultados[existingIdx] : null;
  const incomingIsReal = realtimeSyncService.isRealSource(fonte);
  const existingIsReal = existing && realtimeSyncService.isRealSource(existing.fonte);
  const incomingPriority = realtimeSyncService.getSourcePriority(fonte);
  const existingPriority = existing ? realtimeSyncService.getSourcePriority(existing.fonte) : 0;

  // Precedência por prioridade de fonte: Caixa Oficial (100) > Mirrors (80-85) > Bicho Live (60) > Simulador (10)
  if (existing && incomingPriority < existingPriority) {
    return {
      action: existingIsReal && !incomingIsReal ? 'skipped_real_precedence' : 'skipped_higher_priority_source',
      resultado: existing,
      settlement: { settledPules: 0, winners: 0, totalAwarded: 0, numeroGanhador: existing.numero_ganhador }
    };
  }

  const unchanged = existing &&
    existing.numero_ganhador === numeroGanhador &&
    (existing.concurso || null) === (concurso || null) &&
    existing.fonte === fonte;

  if (unchanged) {
    let settlement = { settledPules: 0, winners: 0, totalAwarded: 0, numeroGanhador };
    if (settle) {
      settlement = await settlementService.settleLotteryDraw({
        loteria: lotNorm,
        horarioCodigo,
        data: dataISO,
        premios,
        dezenasSorteio
      });
    }
    return { action: 'unchanged', resultado: existing, settlement };
  }

  const row = {
    id: existing ? existing.id : crypto.randomUUID(),
    loteria: lotNorm,
    loteriaNome: LOTERIAS_SEED.find((l) => l.slug === lotNorm)?.nome || lotNorm.toUpperCase(),
    horario_codigo: horarioCodigo || null,
    horarioNome: horarioNome || HORARIOS_SEED.find((h) => h.codigo === horarioCodigo)?.nome || `${lotNorm.toUpperCase()} ${horaStr}`,
    data: dataISO,
    hora: horaStr,
    premios,
    numeros,
    grupos,
    dezenas_sorteadas: dezenasSorteio,
    numero_ganhador: numeroGanhador,
    fonte: fonte || 'simulador',
    concurso: concurso || null,
    proximo_concurso: proximoConcurso || null,
    data_proximo_concurso: dataProximoConcurso || null,
    valor_estimado_proximo: valorEstimadoProximo || null,
    verificado_em: verificadoEm,
    created_at: existing?.created_at || new Date().toISOString()
  };

  const action = existingIdx >= 0 ? 'updated' : 'inserted';
  if (existingIdx >= 0) {
    mem.resultados[existingIdx] = row;
  } else {
    mem.resultados.unshift(row);
  }

  // Persist to PG if active and requested (best-effort, with fallback for pre-migration schemas)
  if (persistPg) {
    try {
      await dataStore.pgQuery(
        `INSERT INTO public.resultados (loteria, horario_codigo, data, hora, premios, numeros, grupos, fonte, concurso, dezenas_sorteadas, numero_ganhador, proximo_concurso, data_proximo_concurso, valor_estimado_proximo, verificado_em)
         VALUES ($1, $2, $3::date, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9, $10::jsonb, $11, $12, $13::date, $14, $15::timestamptz)
         ON CONFLICT (loteria, data, hora) DO UPDATE SET
           horario_codigo = COALESCE(EXCLUDED.horario_codigo, public.resultados.horario_codigo),
           premios = EXCLUDED.premios,
           numeros = EXCLUDED.numeros,
           grupos = EXCLUDED.grupos,
           fonte = EXCLUDED.fonte,
           concurso = COALESCE(EXCLUDED.concurso, public.resultados.concurso),
           dezenas_sorteadas = COALESCE(EXCLUDED.dezenas_sorteadas, public.resultados.dezenas_sorteadas),
           numero_ganhador = COALESCE(EXCLUDED.numero_ganhador, public.resultados.numero_ganhador),
           proximo_concurso = COALESCE(EXCLUDED.proximo_concurso, public.resultados.proximo_concurso),
           data_proximo_concurso = COALESCE(EXCLUDED.data_proximo_concurso, public.resultados.data_proximo_concurso),
           valor_estimado_proximo = COALESCE(EXCLUDED.valor_estimado_proximo, public.resultados.valor_estimado_proximo),
           verificado_em = EXCLUDED.verificado_em
         WHERE public.resultados.fonte <> 'caixa_oficial' OR EXCLUDED.fonte = 'caixa_oficial'`,
        [
          lotNorm,
          horarioCodigo || null,
          dataISO,
          horaStr,
          JSON.stringify(premios),
          JSON.stringify(numeros),
          JSON.stringify(grupos),
          row.fonte,
          row.concurso,
          dezenasSorteio ? JSON.stringify(dezenasSorteio) : null,
          numeroGanhador,
          row.proximo_concurso,
          row.data_proximo_concurso,
          row.valor_estimado_proximo,
          row.verificado_em
        ]
      );
    } catch {
      await dataStore.pgQuery(
        `INSERT INTO public.resultados (loteria, horario_codigo, data, hora, premios, numeros, grupos)
         VALUES ($1, $2, $3::date, $4, $5::jsonb, $6::jsonb, $7::jsonb)
         ON CONFLICT (loteria, data, hora) DO UPDATE SET
           horario_codigo = COALESCE(EXCLUDED.horario_codigo, public.resultados.horario_codigo),
           premios = EXCLUDED.premios,
           numeros = EXCLUDED.numeros,
           grupos = EXCLUDED.grupos`,
        [lotNorm, horarioCodigo || null, dataISO, horaStr, JSON.stringify(premios), JSON.stringify(numeros), JSON.stringify(grupos)]
      ).catch(() => {});
    }
  }

  let settlement = { settledPules: 0, winners: 0, totalAwarded: 0, numeroGanhador };
  if (settle) {
    settlement = await settlementService.settleLotteryDraw({
      loteria: lotNorm,
      horarioCodigo,
      data: dataISO,
      premios,
      dezenasSorteio
    });
  }

  realtimeEventBus.broadcast('draw_published', {
    action,
    resultado: row,
    settlement
  });

  return { action, resultado: row, settlement };
}

function getDueHorariosForDate(dateISO) {
  const todayISO = getTodayIso();
  const isToday = dateISO === todayISO;
  const isPast = dateISO < todayISO;
  const targetDateObj = new Date(`${dateISO}T12:00:00`);
  const dow = Number.isNaN(targetDateObj.getTime()) ? new Date().getDay() : targetDateObj.getDay();
  const nowHHMM = getNowHHMM();

  // Select representative and due draws across all 14 lottery categories
  const due = HORARIOS_SEED.filter((h) => {
    const days = Array.isArray(h.dias_semana) ? h.dias_semana : [0, 1, 2, 3, 4, 5, 6];
    if (!days.includes(dow)) return false;
    if (isPast) return true;
    if (isToday) return String(h.hora_sorteio).slice(0, 5) <= nowHHMM;
    return false;
  });

  // Always include at least the flagship daily schedules if querying today before first draw or past
  if (due.length === 0 && dateISO <= todayISO) {
    return HORARIOS_SEED.filter((h) =>
      ['lt_ptrio_11', 'lt_ptrio_14', 'lt_nacional_15', 'lt_look_14', 'lt_bahia_15', 'lt_zbixo24_11'].includes(h.codigo)
    );
  }
  return due;
}

async function ensureDailyResultsPopulated(
  dateISO = getTodayIso(),
  { settle = true, allowSimulatedFallback = !realtimeSyncService.isLiveFeedsEnabled() } = {}
) {
  const mem = dataStore.getMemoryStore();
  const cleanDate = String(dateISO || getTodayIso()).slice(0, 10);
  const todayISO = getTodayIso();
  if (cleanDate > todayISO) return [];

  // Sincroniza feeds reais antes de consultar/popular resultados
  if (realtimeSyncService.isLiveFeedsEnabled()) {
    try {
      await realtimeSyncService.syncForDateIfStale(cleanDate, { settle });
    } catch { /* fallback resiliente */ }
  }

  if (!allowSimulatedFallback) {
    return [];
  }

  const existingForDate = mem.resultados.filter((r) => String(r.data).slice(0, 10) === cleanDate);
  const existingKeys = new Set(existingForDate.map((r) => `${r.loteria}:${r.horario_codigo || r.hora}`));
  const hasPendingMemBets = settle && mem.apostas.some(
    (a) => a.status === 'ativa' && !a.isCanceled && (!a.executionDate || String(a.executionDate).slice(0, 10) === cleanDate)
  );

  const generated = [];
  const dueHorarios = getDueHorariosForDate(cleanDate);

  // Limit automatic population per date to keep payloads fast (max ~24 due draws, prioritizing major + recent)
  const sortedDue = [...dueHorarios].sort((a, b) => String(b.hora_sorteio).localeCompare(String(a.hora_sorteio)));
  for (const h of sortedDue.slice(0, 28)) {
    const key = `${h.loteria_slug}:${h.codigo}`;
    if (existingKeys.has(key)) continue;
    const milhares = deterministicMilhares(`${cleanDate}:${h.codigo}`, 5);
    const out = await publishDrawRecord({
      loteria: h.loteria_slug,
      horarioCodigo: h.codigo,
      horarioNome: h.nome,
      data: cleanDate,
      hora: h.hora_sorteio,
      milhares,
      fonte: 'simulador',
      settle: hasPendingMemBets,
      persistPg: false
    });
    generated.push(out.resultado);
    existingKeys.add(key);
  }

  // Always populate CEF / Uruguaia daily draws for today and past dates so ResultadosView covers every lottery game
  if (cleanDate <= todayISO) {
    const cefSpecs = [
      { loteria: 'quininha', codigo: `quininha_${cleanDate}`, nome: 'QUINA CEF (QUININHA)', hora: '20:00', count: 5, max: 80 },
      { loteria: 'seninha', codigo: `megasena_cef_${cleanDate}`, nome: 'MEGA-SENA CEF (SENINHA)', hora: '20:00', count: 6, max: 60 },
      { loteria: 'lotinha', codigo: `lotofacil_${cleanDate}`, nome: 'LOTOFÁCIL CEF (LOTINHA)', hora: '20:00', count: 15, max: 25 },
      { loteria: 'uruguaia', codigo: 'uruguaia', nome: 'QUINIELA URUGUAY', hora: '21:00', count: 0, max: 0 }
    ];
    for (const spec of cefSpecs) {
      const key = `${spec.loteria}:${spec.codigo}`;
      if (existingKeys.has(key)) continue;
      // Se já existir qualquer resultado real daquela modalidade CEF na memória, não cria simulador duplicado com outra data
      const hasRealCef = ['quininha', 'seninha', 'lotinha'].includes(spec.loteria) &&
        existingForDate.some((r) => r.loteria === spec.loteria && realtimeSyncService.isRealSource(r.fonte));
      if (hasRealCef) continue;

      const milhares = deterministicMilhares(`${cleanDate}:${spec.loteria}`, 5);
      const dezenasSorteio = spec.count > 0
        ? deterministicUniqueDezenas(`${cleanDate}:${spec.loteria}`, spec.count, spec.max)
        : null;
      const out = await publishDrawRecord({
        loteria: spec.loteria,
        horarioCodigo: spec.codigo,
        horarioNome: spec.nome,
        data: cleanDate,
        hora: spec.hora,
        milhares,
        dezenasSorteio,
        fonte: 'simulador',
        settle: hasPendingMemBets,
        persistPg: false
      });
      generated.push(out.resultado);
      existingKeys.add(key);
    }
  }

  return generated;
}

async function settlePendingSportsTickets(modo = 'auto') {
  const mem = dataStore.getMemoryStore();
  let settled = 0;
  let winners = 0;
  let totalAwarded = 0;
  const picks = ['HOME', 'DRAW', 'AWAY'];

  for (const round of mem.casinoRounds) {
    if (round.gameType !== 'sportsbook' || round.status !== 'OPEN') continue;
    const winningPick = modo === 'forcar_vitoria'
      ? round.pick
      : picks[crypto.randomInt(0, picks.length)];
    const won = round.pick === winningPick;
    const payout = won ? walletService.round2(round.potentialReturn || round.stake * round.odd) : 0;
    round.status = won ? 'WON' : 'LOST';
    round.winningPick = winningPick;
    round.numeroGanhador = `${round.eventTitle}: ${winningPick}`;
    round.payout = payout;
    round.settledAt = new Date().toISOString();
    settled++;

    if (won && payout > 0) {
      winners++;
      totalAwarded = walletService.round2(totalAwarded + payout);
      await walletService.adjustBalance(round.user_id, {
        balanceType: 'PREMIO',
        delta: payout,
        txType: 'premio_esportes',
        description: `Prêmio Esportes (${round.eventTitle} · ${winningPick})`,
        idempotencyKey: `settle_sport_${round.id}`
      });
    }
    await dataStore.pgQuery(
      `UPDATE public.casino_rounds SET payout = $2 WHERE id = $1`,
      [round.id, payout]
    );
  }

  return { settled, winners, totalAwarded };
}

async function runPeriodicDrawCycle({
  forcePendingBets = false,
  targetDate = null,
  loteria = null,
  horarioCodigo = null,
  modo = 'auto'
} = {}) {
  const mem = dataStore.getMemoryStore();
  const dataISO = String(targetDate || getTodayIso()).slice(0, 10);

  let drawsGenerated = 0;
  let settledPules = 0;
  let winners = 0;
  let totalAwarded = 0;
  const generatedResults = [];

  // 1. Ensure clock-due draws for targetDate are populated (without settling prematurely when targeting/forcing specific draws)
  const shouldAutoSettleDuringPopulate = !forcePendingBets && !loteria && modo !== 'forcar_vitoria';
  const allowSimulatedFallback = Boolean(forcePendingBets) || !realtimeSyncService.isLiveFeedsEnabled();
  const autoPopulated = await ensureDailyResultsPopulated(dataISO, {
    settle: shouldAutoSettleDuringPopulate,
    allowSimulatedFallback
  });
  drawsGenerated += autoPopulated.length;
  generatedResults.push(...autoPopulated);

  // 2. If forcePendingBets or explicit draw requested, generate/run draws for all active bets!
  if (forcePendingBets || loteria) {
    // Hydrate any active DB apostas first
    const pgActive = await dataStore.pgQuery(
      `SELECT * FROM public.apostas WHERE status = 'ativa' AND COALESCE(is_canceled, FALSE) = FALSE`
    );
    if (pgActive?.rows?.length > 0) {
      const puleService = require('./puleService');
      for (const r of pgActive.rows) {
        const mapped = puleService.mapApostaRowToPule(r);
        if (!mem.apostas.some((a) => a.id === mapped.id)) {
          mem.apostas.push(mapped);
        }
      }
    }

    const activeBets = mem.apostas.filter((a) => !a.isCanceled && a.status === 'ativa');
    const seenGroups = new Map();

    for (const bet of activeBets) {
      const betDate = bet.executionDate || bet.dataSorteio || dataISO;
      const betTipo = String(bet.tipo || 'loterias').toLowerCase();
      let betLot = String(bet.loteriaSlug || '').toLowerCase();
      let betHour = String(bet.horarioCodigo || '').toLowerCase();

      if (['quininha', 'seninha', 'lotinha', 'uruguaia'].includes(betTipo)) {
        betLot = betTipo;
        betHour = betHour || `${betTipo}_${betDate}`;
      } else {
        if (!betLot || betLot === 'todas') betLot = 'rio_federal';
        if (!betHour || betHour === 'todas') betHour = 'lt_ptrio_14';
      }

      const key = `${betDate}:${betLot}:${betHour}`;
      if (!seenGroups.has(key)) {
        seenGroups.set(key, { betDate, betTipo, betLot, betHour, sampleBet: bet });
      }
    }

    // If an explicit lottery/schedule was passed without active bets, still draw it
    if (loteria && seenGroups.size === 0) {
      const lotNorm = String(loteria).toLowerCase();
      const hourNorm = horarioCodigo || `${lotNorm}_${getNowHHMM().replace(':', '')}`;
      seenGroups.set(`${dataISO}:${lotNorm}:${hourNorm}`, {
        betDate: dataISO,
        betTipo: ['quininha', 'seninha', 'lotinha', 'uruguaia'].includes(lotNorm) ? lotNorm : 'loterias',
        betLot: lotNorm,
        betHour: hourNorm,
        sampleBet: null
      });
    }

    // Also include active Fazendinha bets
    for (const fb of mem.fazendinhaApostas.filter((x) => x.status === 'ativa')) {
      const fbDate = fb.executionAt || dataISO;
      const key = `${fbDate}:rio_federal:lt_ptrio_21`;
      if (!seenGroups.has(key)) {
        seenGroups.set(key, {
          betDate: fbDate,
          betTipo: 'fazendinha',
          betLot: 'rio_federal',
          betHour: 'lt_ptrio_21',
          sampleBet: { modalidade: `fazendinha_${String(fb.type || 'grupo').toLowerCase()}`, palpites: fb.palpites }
        });
      }
    }

    for (const grp of seenGroups.values()) {
      const isForceWin = modo === 'forcar_vitoria' && grp.sampleBet;
      let milhares = isForceWin ? buildWinningHintMilhares(grp.sampleBet) : randomMilhares(5);
      let dezenasSorteio = null;

      if (grp.betLot === 'quininha') {
        dezenasSorteio = isForceWin
          ? buildWinningHintDezenas(grp.sampleBet, 5, 80)
          : randomUniqueDezenas(5, 80);
      } else if (grp.betLot === 'seninha') {
        dezenasSorteio = isForceWin
          ? buildWinningHintDezenas(grp.sampleBet, 6, 60)
          : randomUniqueDezenas(6, 60);
      } else if (grp.betLot === 'lotinha') {
        dezenasSorteio = isForceWin
          ? buildWinningHintDezenas(grp.sampleBet, 15, 25)
          : randomUniqueDezenas(15, 25);
      }

      const horObj = HORARIOS_SEED.find((h) => h.codigo === grp.betHour);
      const out = await publishDrawRecord({
        loteria: grp.betLot,
        horarioCodigo: grp.betHour,
        horarioNome: horObj?.nome || grp.sampleBet?.horarioNome || `${grp.betLot.toUpperCase()} ${getNowHHMM()}`,
        data: grp.betDate,
        hora: horObj?.hora_sorteio || getNowHHMM(),
        milhares,
        dezenasSorteio,
        settle: true
      });
      drawsGenerated++;
      generatedResults.push(out.resultado);
      settledPules += out.settlement.settledPules || 0;
      winners += out.settlement.winners || 0;
      totalAwarded = walletService.round2(totalAwarded + (out.settlement.totalAwarded || 0));
    }

    const spOut = await settlePendingSportsTickets(modo);
    settledPules += spOut.settled;
    winners += spOut.winners;
    totalAwarded = walletService.round2(totalAwarded + spOut.totalAwarded);
  }

  // If no bets existed and no due draws were newly created, run one fresh live extraction for the next active lottery if forcePendingBets
  if (forcePendingBets && drawsGenerated === 0) {
    const sampleH = HORARIOS_SEED[0];
    const out = await publishDrawRecord({
      loteria: sampleH.loteria_slug,
      horarioCodigo: sampleH.codigo,
      horarioNome: sampleH.nome,
      data: dataISO,
      hora: getNowHHMM(),
      milhares: randomMilhares(5),
      settle: true
    });
    drawsGenerated++;
    generatedResults.push(out.resultado);
  }

  lastCycleInfo = {
    lastRunAt: new Date().toISOString(),
    drawsGenerated,
    settledPules,
    winners,
    totalAwarded
  };

  return {
    ok: true,
    ...lastCycleInfo,
    resultados: generatedResults
  };
}

function getSchedulerStatus() {
  return {
    active: Boolean(schedulerTimer),
    ...lastCycleInfo
  };
}

function startPeriodicDrawScheduler({ intervalMs = 30000 } = {}) {
  if (process.env.NODE_ENV === 'test' || process.env.ZBIXO_DISABLE_SCHEDULER === '1') {
    return { stop: () => {} };
  }
  if (schedulerTimer) {
    return { stop: stopPeriodicDrawScheduler };
  }

  const syncIntervalMs = realtimeSyncService.getConfiguredSyncIntervalMs();

  const initTimer = setTimeout(() => {
    realtimeSyncService.runFullRealtimeSync({ settle: true, forceRefresh: true, backfillCaixa: 2 }).catch((err) => {
      console.error('Erro na sincronização inicial em tempo real:', err.message);
    });
    runPeriodicDrawCycle({ forcePendingBets: false }).catch((err) => {
      console.error('Erro no ciclo inicial de sorteios:', err.message);
    });
  }, 2000);
  if (typeof initTimer.unref === 'function') initTimer.unref();

  schedulerTimer = setInterval(() => {
    runPeriodicDrawCycle({ forcePendingBets: false }).catch((err) => {
      console.error('Erro no agendador periódico de sorteios:', err.message);
    });
  }, intervalMs);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();

  realtimeSyncTimer = setInterval(() => {
    realtimeSyncService.runFullRealtimeSync({ settle: true, forceRefresh: true }).catch((err) => {
      console.error('Erro na sincronização periódica de APIs reais:', err.message);
    });
  }, syncIntervalMs);
  if (typeof realtimeSyncTimer.unref === 'function') realtimeSyncTimer.unref();

  caixaBurstTimer = setInterval(() => {
    if (!caixaApiService.isCaixaDrawWindowNow()) return;
    realtimeSyncService.syncCaixaDraws({ settle: true, forceRefresh: true, probeNextContest: true }).catch((err) => {
      console.error('Erro no burst polling da Caixa:', err.message);
    });
  }, 60000);
  if (typeof caixaBurstTimer.unref === 'function') caixaBurstTimer.unref();

  return { stop: stopPeriodicDrawScheduler };
}

function stopPeriodicDrawScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (realtimeSyncTimer) {
    clearInterval(realtimeSyncTimer);
    realtimeSyncTimer = null;
  }
  if (caixaBurstTimer) {
    clearInterval(caixaBurstTimer);
    caixaBurstTimer = null;
  }
}

module.exports = {
  getTodayIso,
  ensureDailyResultsPopulated,
  publishDrawRecord,
  runPeriodicDrawCycle,
  startPeriodicDrawScheduler,
  stopPeriodicDrawScheduler,
  getSchedulerStatus
};
