const ESPN_LEAGUES = [
  { slug: 'bra.1', label: 'Brasileirão Série A' },
  { slug: 'uefa.champions', label: 'UEFA Champions League' },
  { slug: 'conmebol.libertadores', label: 'Copa Libertadores' },
  { slug: 'esp.1', label: 'La Liga' },
  { slug: 'eng.1', label: 'Premier League' }
];

const FALLBACK_EVENTS = [
  {
    id: 'evt_bra_arg',
    league: 'Eliminatórias Sul-Americanas',
    home: 'Brasil',
    away: 'Argentina',
    startsAt: '2026-11-25T21:30:00Z',
    state: 'pre',
    statusDetail: 'Agendado',
    isLive: false,
    isFinished: false,
    score: { home: 0, away: 0 },
    odds: { HOME: 2.1, DRAW: 3.2, AWAY: 3.4 },
    source: 'fallback'
  },
  {
    id: 'evt_fla_pal',
    league: 'Brasileirão Série A',
    home: 'Flamengo',
    away: 'Palmeiras',
    startsAt: '2026-11-25T20:00:00Z',
    state: 'pre',
    statusDetail: 'Agendado',
    isLive: false,
    isFinished: false,
    score: { home: 0, away: 0 },
    odds: { HOME: 2.35, DRAW: 3.1, AWAY: 2.9 },
    source: 'fallback'
  },
  {
    id: 'evt_rma_fcb',
    league: 'La Liga',
    home: 'Real Madrid',
    away: 'Barcelona',
    startsAt: '2026-11-26T17:00:00Z',
    state: 'pre',
    statusDetail: 'Agendado',
    isLive: false,
    isFinished: false,
    score: { home: 0, away: 0 },
    odds: { HOME: 2.0, DRAW: 3.5, AWAY: 3.6 },
    source: 'fallback'
  }
];

const CACHE_TTL_MS = 90 * 1000;
let cachedResult = null;
let cachedAt = 0;

function deterministicOdds(eventId) {
  let h = 2166136261;
  for (const ch of String(eventId || '0')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const n1 = (Math.abs(h) % 140) / 100;
  const n2 = (Math.abs(h >> 4) % 140) / 100;
  const home = Number((1.65 + n1).toFixed(2));
  const away = Number((1.85 + n2).toFixed(2));
  const draw = Number((3.0 + ((n1 + n2) % 0.7)).toFixed(2));
  return { HOME: home, DRAW: draw, AWAY: away };
}

function parseEspnScoreboard(leagueLabel, payload) {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  const list = [];

  for (const e of events) {
    const comp = e.competitions?.[0];
    const competitors = comp?.competitors || [];
    const home = competitors.find((c) => c.homeAway === 'home') || competitors[0];
    const away = competitors.find((c) => c.homeAway === 'away') || competitors[1];
    if (!home || !away) continue;

    const state = String(e.status?.type?.state || 'pre').toLowerCase();
    const homeScore = Number(home.score ?? 0) || 0;
    const awayScore = Number(away.score ?? 0) || 0;

    list.push({
      id: `espn_${e.id}`,
      externalId: String(e.id),
      league: leagueLabel,
      home: home.team?.displayName || home.team?.shortDisplayName || 'Casa',
      away: away.team?.displayName || away.team?.shortDisplayName || 'Fora',
      startsAt: e.date || new Date().toISOString(),
      state,
      statusDetail: e.status?.type?.shortDetail || (state === 'in' ? 'Ao vivo' : state === 'post' ? 'Encerrado' : 'Agendado'),
      isLive: state === 'in',
      isFinished: state === 'post',
      score: { home: homeScore, away: awayScore },
      odds: deterministicOdds(e.id),
      source: 'espn_live'
    });
  }
  return list;
}

function resolveOutcomeForEvent(event) {
  if (!event || !event.isFinished) return null;
  const h = Number(event.score?.home ?? 0);
  const a = Number(event.score?.away ?? 0);
  if (h > a) return 'HOME';
  if (a > h) return 'AWAY';
  return 'DRAW';
}

async function fetchJsonTimeout(url, fetchImpl, timeoutMs = 5500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'ZBIXO-Sports/1.0' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getLiveSportsEvents({ forceRefresh = false, fetchImpl = globalThis.fetch, timeoutMs = 5500 } = {}) {
  if (!forceRefresh && cachedResult && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedResult;
  }

  // Isolamento em NODE_ENV=test salvo se fetchImpl for explicitamente injetado ou ZBIXO_LIVE_FEEDS=true
  const isCustomFetch = fetchImpl && fetchImpl !== globalThis.fetch;
  if (process.env.NODE_ENV === 'test' && !isCustomFetch && process.env.ZBIXO_LIVE_FEEDS !== 'true') {
    return FALLBACK_EVENTS;
  }

  const settled = await Promise.allSettled(
    ESPN_LEAGUES.map((lg) =>
      fetchJsonTimeout(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard`,
        fetchImpl,
        timeoutMs
      ).then((json) => parseEspnScoreboard(lg.label, json))
    )
  );

  const liveEvents = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      liveEvents.push(...r.value);
    }
  }

  if (liveEvents.length > 0) {
    // Priorizar eventos ao vivo e agendados antes dos encerrados
    const order = { in: 0, pre: 1, post: 2 };
    liveEvents.sort((a, b) => (order[a.state] ?? 1) - (order[b.state] ?? 1) || String(a.startsAt).localeCompare(String(b.startsAt)));
    cachedResult = liveEvents.slice(0, 20);
    cachedAt = Date.now();
    return cachedResult;
  }

  return cachedResult || FALLBACK_EVENTS;
}

function findCachedEventById(eventId) {
  const pool = cachedResult ? [...cachedResult, ...FALLBACK_EVENTS] : FALLBACK_EVENTS;
  return pool.find((e) => e.id === eventId) || null;
}

function clearSportsCache() {
  cachedResult = null;
  cachedAt = 0;
}

module.exports = {
  ESPN_LEAGUES,
  FALLBACK_EVENTS,
  parseEspnScoreboard,
  resolveOutcomeForEvent,
  getLiveSportsEvents,
  findCachedEventById,
  clearSportsCache
};
