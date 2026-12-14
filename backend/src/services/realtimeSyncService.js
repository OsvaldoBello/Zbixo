const crypto = require('node:crypto');
const dataStore = require('./dataStore');
const walletService = require('./walletService');
const caixaApiService = require('./caixaApiService');
const bichoLiveService = require('./bichoLiveService');
const sportsLiveService = require('./sportsLiveService');
const zbixoOwnDrawService = require('./zbixoOwnDrawService');
const realtimeEventBus = require('./realtimeEventBus');

const REAL_SOURCES = new Set([
  'caixa_oficial',
  'caixa_guidi',
  'caixa_mirror',
  'zbixo_oficial',
  'resultadofacil',
  'deunoposte',
  'bichors',
  'espn_live'
]);

const SOURCE_PRIORITY = {
  caixa_oficial: 100,
  zbixo_oficial: 95,
  caixa_guidi: 85,
  caixa_mirror: 80,
  resultadofacil: 60,
  deunoposte: 60,
  bichors: 60,
  espn_live: 60,
  manual: 40,
  simulador: 10
};

const MAX_SYNC_DELAY_MS = 10 * 60 * 1000;
const DEFAULT_SYNC_INTERVAL_MS = 120 * 1000;
const CAIXA_BURST_INTERVAL_MS = 60 * 1000;

const syncState = {
  lastSyncAt: null,
  lastDateSynced: new Map(),
  inFlight: null,
  providers: {
    caixa: { status: 'idle', lastSuccessAt: null, lastError: null, count: 0, directBankOnlyOk: false, modalities: {} },
    bicho: { status: 'idle', lastSuccessAt: null, lastError: null, count: 0 },
    zbixoOwn: { status: 'idle', lastSuccessAt: null, lastError: null, count: 0 },
    sports: { status: 'idle', lastSuccessAt: null, lastError: null, count: 0 }
  },
  logs: []
};

function getSourcePriority(fonte) {
  const key = String(fonte || '').toLowerCase();
  return SOURCE_PRIORITY[key] ?? 0;
}

function getConfiguredSyncIntervalMs() {
  const raw = Number(process.env.ZBIXO_SYNC_INTERVAL_MS || DEFAULT_SYNC_INTERVAL_MS);
  if (!Number.isFinite(raw)) return DEFAULT_SYNC_INTERVAL_MS;
  return Math.min(300000, Math.max(30000, raw));
}

function buildSlaSummary() {
  const lastTs = syncState.lastSyncAt ? Date.parse(syncState.lastSyncAt) : null;
  const lastSyncAgeSeconds = lastTs && !Number.isNaN(lastTs)
    ? Math.max(0, Math.floor((Date.now() - lastTs) / 1000))
    : null;
  return {
    maxDelaySeconds: Math.round(MAX_SYNC_DELAY_MS / 1000),
    targetSyncIntervalSeconds: Math.round(getConfiguredSyncIntervalMs() / 1000),
    caixaBurstIntervalSeconds: Math.round(CAIXA_BURST_INTERVAL_MS / 1000),
    caixaDrawWindowActive: caixaApiService.isCaixaDrawWindowNow(),
    lastSyncAgeSeconds,
    slaCompliant: lastSyncAgeSeconds !== null ? lastSyncAgeSeconds <= Math.round(MAX_SYNC_DELAY_MS / 1000) : false
  };
}

function isRealSource(fonte) {
  if (!fonte) return false;
  return REAL_SOURCES.has(String(fonte).toLowerCase());
}

function isLiveFeedsEnabled(fetchImpl = globalThis.fetch) {
  if (process.env.ZBIXO_LIVE_FEEDS === 'false') return false;
  if (fetchImpl && fetchImpl !== globalThis.fetch) return true;
  if (process.env.NODE_ENV === 'test' && process.env.ZBIXO_LIVE_FEEDS !== 'true') return false;
  return true;
}

async function recordSyncLog({ provider, category, status, itemsIngested = 0, settledPules = 0, durationMs = 0, errorMessage = null }) {
  const entry = {
    id: crypto.randomUUID(),
    provider,
    category,
    status,
    itemsIngested,
    settledPules,
    durationMs,
    errorMessage,
    syncedAt: new Date().toISOString()
  };
  syncState.logs.unshift(entry);
  if (syncState.logs.length > 20) syncState.logs.length = 20;

  await dataStore.pgQuery(
    `INSERT INTO public.feed_sync_logs (id, provider, category, status, items_ingested, settled_pules, duration_ms, error_message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [entry.id, provider, category, status, itemsIngested, settledPules, durationMs, errorMessage]
  ).catch(() => {});
}

async function syncCaixaDraws({
  settle = true,
  forceRefresh = false,
  probeNextContest = false,
  backfillCount = 0,
  directOnly = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000
} = {}) {
  const start = Date.now();
  const drawSchedulerService = require('./drawSchedulerService');
  const caixaRes = backfillCount > 0
    ? await caixaApiService.fetchRecentCaixaDraws({
        count: 1 + backfillCount,
        forceRefresh,
        probeNextContest,
        directOnly,
        fetchImpl,
        timeoutMs
      })
    : await caixaApiService.fetchAllCaixaModalities({
        forceRefresh,
        probeNextContest,
        directOnly,
        fetchImpl,
        timeoutMs
      });
  const { items, errors } = caixaRes;
  const latestItems = Array.isArray(caixaRes.latest) ? caixaRes.latest : items;

  let newDraws = 0;
  let updatedDraws = 0;
  let settledPules = 0;
  let winners = 0;
  let totalAwarded = 0;
  const published = [];

  for (const item of items) {
    const out = await drawSchedulerService.publishDrawRecord({
      loteria: item.loteriaSlug,
      horarioCodigo: item.horarioCodigo,
      horarioNome: item.horarioNome,
      data: item.dataApuracao,
      hora: item.hora,
      milhares: item.milhares,
      dezenasSorteio: item.modalidade === 'federal' ? null : item.dezenas,
      fonte: item.fonte,
      concurso: item.concurso,
      proximoConcurso: item.proximoConcurso,
      dataProximoConcurso: item.dataProximoConcurso,
      valorEstimadoProximo: item.valorEstimadoProximo,
      settle
    });
    if (out.action === 'inserted') newDraws++;
    else if (out.action === 'updated') updatedDraws++;
    settledPules += out.settlement?.settledPules || 0;
    winners += out.settlement?.winners || 0;
    totalAwarded = walletService.round2(totalAwarded + (out.settlement?.totalAwarded || 0));
    published.push(out.resultado);
  }

  const ok = latestItems.length > 0;
  const modalitiesMap = { ...(syncState.providers.caixa.modalities || {}) };
  const syncedAt = new Date().toISOString();
  for (const item of latestItems) {
    modalitiesMap[item.modalidade] = {
      concurso: item.concurso,
      dataApuracao: item.dataApuracao,
      proximoConcurso: item.proximoConcurso,
      dataProximoConcurso: item.dataProximoConcurso,
      fonte: item.fonte,
      directBankApi: Boolean(item.directBankApi),
      latencyMs: item.latencyMs ?? null,
      syncedAt
    };
  }
  const directBankOnlyOk = latestItems.length === 4 && latestItems.every((i) => i.fonte === 'caixa_oficial');

  syncState.providers.caixa = {
    status: ok ? 'ok' : 'error',
    lastSuccessAt: ok ? syncedAt : syncState.providers.caixa.lastSuccessAt,
    lastError: errors.length ? errors.map((e) => `${e.modalidade}: ${e.error}`).join('; ') : null,
    count: latestItems.length,
    directBankOnlyOk,
    modalities: modalitiesMap
  };

  await recordSyncLog({
    provider: 'caixa_api',
    category: 'cef',
    status: ok ? 'ok' : 'error',
    itemsIngested: items.length,
    settledPules,
    durationMs: Date.now() - start,
    errorMessage: syncState.providers.caixa.lastError
  });

  return { items: published, latestCount: latestItems.length, newDraws, updatedDraws, settledPules, winners, totalAwarded, errors };
}

async function syncBichoDraws({
  dateISO = bichoLiveService.getBrasiliaTodayIso(),
  states = bichoLiveService.DEFAULT_RF_STATES,
  settle = true,
  forceRefresh = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000
} = {}) {
  const start = Date.now();
  const drawSchedulerService = require('./drawSchedulerService');
  const { items, errors } = await bichoLiveService.fetchAllLiveBicho({
    dateISO,
    states,
    forceRefresh,
    fetchImpl,
    timeoutMs
  });

  let newDraws = 0;
  let updatedDraws = 0;
  let settledPules = 0;
  let winners = 0;
  let totalAwarded = 0;
  const published = [];

  for (const item of items) {
    const out = await drawSchedulerService.publishDrawRecord({
      loteria: item.loteria,
      horarioCodigo: item.horarioCodigo,
      horarioNome: item.horarioNome,
      data: item.data,
      hora: item.hora,
      milhares: item.milhares,
      fonte: item.fonte,
      settle
    });
    if (out.action === 'inserted') newDraws++;
    else if (out.action === 'updated') updatedDraws++;
    settledPules += out.settlement?.settledPules || 0;
    winners += out.settlement?.winners || 0;
    totalAwarded = walletService.round2(totalAwarded + (out.settlement?.totalAwarded || 0));
    published.push(out.resultado);
  }

  const ok = items.length > 0;
  syncState.providers.bicho = {
    status: ok ? 'ok' : (errors.length ? 'error' : 'empty'),
    lastSuccessAt: ok ? new Date().toISOString() : syncState.providers.bicho.lastSuccessAt,
    lastError: errors.length ? errors.slice(0, 3).join('; ') : null,
    count: items.length
  };

  await recordSyncLog({
    provider: 'resultadofacil_deunoposte',
    category: 'bicho',
    status: ok ? 'ok' : 'partial',
    itemsIngested: items.length,
    settledPules,
    durationMs: Date.now() - start,
    errorMessage: syncState.providers.bicho.lastError
  });

  return { items: published, newDraws, updatedDraws, settledPules, winners, totalAwarded, errors };
}

async function syncSportsAndSettle({ forceRefresh = false, fetchImpl = globalThis.fetch, timeoutMs = 5500 } = {}) {
  const start = Date.now();
  const events = await sportsLiveService.getLiveSportsEvents({ forceRefresh, fetchImpl, timeoutMs });
  const eventMap = new Map(events.map((e) => [e.id, e]));
  const mem = dataStore.getMemoryStore();

  let settled = 0;
  let winners = 0;
  let totalAwarded = 0;

  for (const round of mem.casinoRounds) {
    if (round.gameType !== 'sportsbook' || round.status !== 'OPEN') continue;
    const evt = eventMap.get(round.eventId);
    const winningPick = sportsLiveService.resolveOutcomeForEvent(evt);
    if (!winningPick) continue;

    const won = round.pick === winningPick;
    const payout = won ? walletService.round2(round.potentialReturn || round.stake * round.odd) : 0;
    round.status = won ? 'WON' : 'LOST';
    round.winningPick = winningPick;
    round.numeroGanhador = `${round.eventTitle}: ${evt.score.home}x${evt.score.away} (${winningPick})`;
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
        description: `Prêmio Esportes (${round.eventTitle} · ${evt.score.home}x${evt.score.away})`,
        idempotencyKey: `settle_sport_${round.id}`
      });
    }
    await dataStore.pgQuery(
      `UPDATE public.casino_rounds SET payout = $2 WHERE id = $1`,
      [round.id, payout]
    ).catch(() => {});
  }

  const liveCount = events.filter((e) => e.source === 'espn_live').length;
  syncState.providers.sports = {
    status: liveCount > 0 ? 'ok' : 'fallback',
    lastSuccessAt: liveCount > 0 ? new Date().toISOString() : syncState.providers.sports.lastSuccessAt,
    lastError: null,
    count: events.length
  };

  await recordSyncLog({
    provider: 'espn_scoreboard',
    category: 'sports',
    status: liveCount > 0 ? 'ok' : 'fallback',
    itemsIngested: events.length,
    settledPules: settled,
    durationMs: Date.now() - start
  });

  return { eventsCount: events.length, liveCount, settled, winners, totalAwarded };
}

async function syncZbixoOwnDraws({
  dateISO = bichoLiveService.getBrasiliaTodayIso(),
  settle = true
} = {}) {
  const start = Date.now();
  const drawSchedulerService = require('./drawSchedulerService');
  const cleanDate = String(dateISO || bichoLiveService.getBrasiliaTodayIso()).slice(0, 10);
  const dueDraws = zbixoOwnDrawService.getDueOwnDraws(cleanDate);

  let newDraws = 0;
  let updatedDraws = 0;
  let settledPules = 0;
  let winners = 0;
  let totalAwarded = 0;
  const published = [];

  for (const item of dueDraws) {
    const out = await drawSchedulerService.publishDrawRecord({
      loteria: item.loteria,
      horarioCodigo: item.horarioCodigo,
      horarioNome: item.horarioNome,
      data: item.data,
      hora: item.hora,
      milhares: item.milhares,
      fonte: 'zbixo_oficial',
      settle,
      persistPg: true
    });
    if (out.action === 'inserted') newDraws++;
    else if (out.action === 'updated') updatedDraws++;
    settledPules += out.settlement?.settledPules || 0;
    winners += out.settlement?.winners || 0;
    totalAwarded = walletService.round2(totalAwarded + (out.settlement?.totalAwarded || 0));
    published.push(out.resultado);
  }

  const syncedAt = new Date().toISOString();
  syncState.providers.zbixoOwn = {
    status: 'ok',
    lastSuccessAt: syncedAt,
    lastError: null,
    count: dueDraws.length
  };

  await recordSyncLog({
    provider: 'zbixo_own_engine',
    category: 'bancas_proprias',
    status: 'ok',
    itemsIngested: dueDraws.length,
    settledPules,
    durationMs: Date.now() - start
  });

  return { items: published, newDraws, updatedDraws, settledPules, winners, totalAwarded };
}

async function runFullRealtimeSync({
  dateISO = bichoLiveService.getBrasiliaTodayIso(),
  forceRefresh = false,
  settle = true,
  backfillCaixa = 0,
  probeNextContest = caixaApiService.isCaixaDrawWindowNow(),
  fetchImpl = globalThis.fetch
} = {}) {
  const cleanDate = String(dateISO || bichoLiveService.getBrasiliaTodayIso()).slice(0, 10);
  if (!isLiveFeedsEnabled(fetchImpl)) {
    return {
      ok: true,
      skipped: true,
      reason: 'live_feeds_disabled',
      syncedAt: new Date().toISOString(),
      newDraws: 0,
      updatedDraws: 0,
      settledPules: 0,
      winners: 0,
      totalAwarded: 0
    };
  }

  if (syncState.inFlight) {
    return syncState.inFlight;
  }

  syncState.inFlight = (async () => {
    try {
      const [caixaRes, bichoRes, ownRes, sportsRes] = await Promise.all([
        syncCaixaDraws({
          settle,
          forceRefresh,
          probeNextContest,
          backfillCount: backfillCaixa,
          fetchImpl
        }),
        syncBichoDraws({ dateISO: cleanDate, settle, forceRefresh, fetchImpl }),
        syncZbixoOwnDraws({ dateISO: cleanDate, settle }),
        syncSportsAndSettle({ forceRefresh, fetchImpl })
      ]);

      syncState.lastSyncAt = new Date().toISOString();
      syncState.lastDateSynced.set(cleanDate, Date.now());

      const summary = {
        ok: true,
        date: cleanDate,
        syncedAt: syncState.lastSyncAt,
        caixaIngested: caixaRes.items.length,
        bichoIngested: bichoRes.items.length,
        ownIngested: ownRes.items.length,
        sportsIngested: sportsRes.eventsCount,
        newDraws: caixaRes.newDraws + bichoRes.newDraws + ownRes.newDraws,
        updatedDraws: caixaRes.updatedDraws + bichoRes.updatedDraws + ownRes.updatedDraws,
        settledPules: caixaRes.settledPules + bichoRes.settledPules + ownRes.settledPules + sportsRes.settled,
        winners: caixaRes.winners + bichoRes.winners + ownRes.winners + sportsRes.winners,
        totalAwarded: walletService.round2(
          caixaRes.totalAwarded + bichoRes.totalAwarded + ownRes.totalAwarded + sportsRes.totalAwarded
        ),
        providers: syncState.providers,
        sla: buildSlaSummary()
      };

      realtimeEventBus.broadcast('sync_completed', summary);
      return summary;
    } finally {
      syncState.inFlight = null;
    }
  })();

  return syncState.inFlight;
}

async function syncForDateIfStale(dateISO, { maxAgeMs = 90000, settle = true, fetchImpl = globalThis.fetch } = {}) {
  if (!isLiveFeedsEnabled(fetchImpl)) return null;
  const cleanDate = String(dateISO || bichoLiveService.getBrasiliaTodayIso()).slice(0, 10);
  const todayISO = bichoLiveService.getBrasiliaTodayIso();
  if (cleanDate > todayISO) return null;

  const lastAt = syncState.lastDateSynced.get(cleanDate) || 0;
  if (Date.now() - lastAt < maxAgeMs) return null;

  return runFullRealtimeSync({ dateISO: cleanDate, forceRefresh: false, settle, fetchImpl });
}

function getRealtimeStatus() {
  return {
    liveFeedsEnabled: isLiveFeedsEnabled(),
    lastSyncAt: syncState.lastSyncAt,
    sseClients: realtimeEventBus.getConnectedClientsCount(),
    providers: syncState.providers,
    sla: buildSlaSummary(),
    recentLogs: syncState.logs.slice(0, 10)
  };
}

module.exports = {
  REAL_SOURCES,
  SOURCE_PRIORITY,
  MAX_SYNC_DELAY_MS,
  getSourcePriority,
  getConfiguredSyncIntervalMs,
  isRealSource,
  isLiveFeedsEnabled,
  syncCaixaDraws,
  syncBichoDraws,
  syncZbixoOwnDraws,
  syncSportsAndSettle,
  runFullRealtimeSync,
  syncForDateIfStale,
  getRealtimeStatus
};
