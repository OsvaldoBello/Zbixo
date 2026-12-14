const CAIXA_DIRECT_BASE_URL = 'https://servicebus2.caixa.gov.br/portaldeloterias/api';
const CAIXA_MODALITIES = ['federal', 'quina', 'megasena', 'lotofacil'];

const GAME_TO_CAIXA_MOD = {
  quininha: 'quina',
  quina: 'quina',
  seninha: 'megasena',
  megasena: 'megasena',
  lotinha: 'lotofacil',
  lotofacil: 'lotofacil',
  federal: 'federal',
  rio_federal: 'federal'
};

const MOD_DRAW_SCHEDULE = {
  quina: { nomeBase: 'QUINA CEF', days: [1, 2, 3, 4, 5, 6], hora: '20:00' },
  megasena: { nomeBase: 'MEGA-SENA CEF', days: [2, 4, 6], hora: '20:00' },
  lotofacil: { nomeBase: 'LOTOFÁCIL CEF', days: [1, 2, 3, 4, 5, 6], hora: '20:00' },
  federal: { nomeBase: 'LOTERIA FEDERAL CEF', days: [0, 3], hora: '20:00' }
};

const CACHE_TTL_MS = 45 * 1000;
const cache = new Map();

function brDateToIso(brDate) {
  if (!brDate) return null;
  const s = String(brDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function getBrasiliaTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function getBrasiliaNowHHMM(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${hour}:${map.minute}`;
}

function isCaixaDrawWindowNow(date = new Date()) {
  const hhmm = getBrasiliaNowHHMM(date);
  return hhmm >= '19:50' && hhmm <= '21:30';
}

function addDaysIso(isoDate, days = 1) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

async function fetchJsonWithTimeout(url, fetchImpl = globalThis.fetch, timeoutMs = 6000) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch indisponível no ambiente');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const isCaixaDirect = String(url).includes('servicebus2.caixa.gov.br');
  const headers = isCaixaDirect
    ? {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        Origin: 'https://loterias.caixa.gov.br',
        Referer: 'https://loterias.caixa.gov.br/',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache'
      }
    : {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ZBIXO-Realtime/1.0',
        Accept: 'application/json'
      };
  try {
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} em ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function deriveMilharesFromDezenas(dezenas = [], concurso = 1) {
  const list = [];
  for (let i = 0; i < 5; i++) {
    const a = dezenas[i % Math.max(1, dezenas.length)] || '01';
    const b = dezenas[(i + 1) % Math.max(1, dezenas.length)] || '02';
    const combined = `${String(a).padStart(2, '0')}${String(b).padStart(2, '0')}`;
    const num = (parseInt(combined, 10) + (Number(concurso) || 0) * (i + 1)) % 10000;
    list.push(String(num).padStart(4, '0'));
  }
  return list;
}

function parseCaixaPayload(modalidade, raw, fonte = 'caixa_oficial', meta = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Payload vazio para ${modalidade}`);
  }
  const mod = String(modalidade).toLowerCase();
  const concurso = Number(raw.numero ?? raw.concurso ?? 0) || null;
  const dataApuracao = brDateToIso(raw.dataApuracao ?? raw.data) || getBrasiliaTodayIso();
  let dataProximoConcurso = brDateToIso(raw.dataProximoConcurso);
  const proximoConcurso = Number(raw.numeroConcursoProximo ?? (concurso ? concurso + 1 : 0)) || null;
  const valorEstimadoProximo = Number(raw.valorEstimadoProximoConcurso ?? raw.valorEstimado ?? 0) || 0;
  const premioPrincipal = Number(raw.listaRateioPremio?.[0]?.valorPremio ?? 0) || 0;
  const localSorteio = raw.localSorteio || null;

  const rawDezenas = Array.isArray(raw.dezenasSorteadasOrdemSorteio) && raw.dezenasSorteadasOrdemSorteio.length > 0
    ? raw.dezenasSorteadasOrdemSorteio
    : Array.isArray(raw.listaDezenas) && raw.listaDezenas.length > 0
      ? raw.listaDezenas
      : Array.isArray(raw.dezenasOrdemSorteio) && raw.dezenasOrdemSorteio.length > 0
        ? raw.dezenasOrdemSorteio
        : Array.isArray(raw.dezenas)
          ? raw.dezenas
          : [];

  if (rawDezenas.length === 0) {
    throw new Error(`Payload sem dezenas para ${mod}`);
  }

  const baseMeta = {
    directBankApi: fonte === 'caixa_oficial',
    localSorteio,
    premioPrincipal,
    fetchedAt: new Date().toISOString(),
    latencyMs: meta.latencyMs ?? null
  };

  if (mod === 'federal') {
    if (!dataProximoConcurso && dataApuracao) {
      dataProximoConcurso = buildScheduleDatesFrom(addDaysIso(dataApuracao, 1), MOD_DRAW_SCHEDULE.federal.days, 1)[0] || null;
    }
    const bilhetesFederais = rawDezenas.slice(0, 5).map((b) => String(b).replace(/\D/g, '').padStart(6, '0'));
    const milhares = bilhetesFederais.map((b) => b.slice(-4));
    return {
      modalidade: 'federal',
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_federal_20',
      horarioNome: concurso ? `FEDERAL #${concurso}` : 'LOTERIA FEDERAL CEF',
      fonte,
      concurso,
      dataApuracao,
      hora: '20:00',
      proximoConcurso,
      dataProximoConcurso,
      valorEstimadoProximo,
      bilhetesFederais,
      milhares,
      dezenas: bilhetesFederais,
      acumulado: Boolean(raw.acumulado),
      ...baseMeta
    };
  }

  const dezenas = rawDezenas
    .map((d) => String(d).replace(/\D/g, '').padStart(2, '0'))
    .sort((a, b) => Number(a) - Number(b));

  const loteriaSlug = mod === 'quina' ? 'quininha' : mod === 'megasena' ? 'seninha' : 'lotinha';
  const horarioPrefix = mod === 'quina' ? 'quininha' : mod === 'megasena' ? 'megasena_cef' : 'lotofacil';
  const nomeMap = {
    quina: 'QUINA CEF (QUININHA)',
    megasena: 'MEGA-SENA CEF (SENINHA)',
    lotofacil: 'LOTOFÁCIL CEF (LOTINHA)'
  };

  return {
    modalidade: mod,
    loteriaSlug,
    horarioCodigo: `${horarioPrefix}_${dataApuracao}`,
    horarioNome: concurso ? `${nomeMap[mod]} #${concurso}` : nomeMap[mod],
    fonte,
    concurso,
    dataApuracao,
    hora: '20:00',
    proximoConcurso,
    dataProximoConcurso,
    valorEstimadoProximo,
    dezenas,
    milhares: deriveMilharesFromDezenas(dezenas, concurso || 1),
    acumulado: Boolean(raw.acumulado),
    ...baseMeta
  };
}

function buildProviderList(modalidade, concurso, { directOnly = false } = {}) {
  const mod = String(modalidade).toLowerCase();
  const suffixCaixa = concurso ? `/${concurso}` : '';
  const suffixGuidi = concurso ? `/${concurso}` : '/ultimo';
  const suffixMirror = concurso ? `/${concurso}` : '/latest';

  const direct = {
    fonte: 'caixa_oficial',
    url: `${CAIXA_DIRECT_BASE_URL}/${mod}${suffixCaixa}`
  };

  if (directOnly || process.env.CAIXA_DIRECT_ONLY === 'true') {
    return [direct];
  }

  return [
    direct,
    {
      fonte: 'caixa_guidi',
      url: `https://api.guidi.dev.br/loteria/${mod}${suffixGuidi}`
    },
    {
      fonte: 'caixa_mirror',
      url: `https://loteriascaixa-api.herokuapp.com/api/${mod}${suffixMirror}`
    }
  ];
}

async function fetchCaixaModality(
  modalidade,
  {
    concurso = null,
    forceRefresh = false,
    probeNextContest = false,
    directOnly = false,
    directRetries = 2,
    fetchImpl = globalThis.fetch,
    timeoutMs = 6000
  } = {}
) {
  const mod = GAME_TO_CAIXA_MOD[String(modalidade || '').toLowerCase()] || String(modalidade || '').toLowerCase();
  if (!CAIXA_MODALITIES.includes(mod)) {
    throw new Error(`Modalidade Caixa não suportada: ${modalidade}`);
  }

  const cacheKey = `${mod}:${concurso || 'latest'}`;
  const cached = cache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const isCustomFetch = fetchImpl && fetchImpl !== globalThis.fetch;
  const providers = buildProviderList(mod, concurso, { directOnly });
  const errors = [];
  let parsed = null;

  for (const provider of providers) {
    const maxAttempts = provider.fonte === 'caixa_oficial' ? 1 + Math.max(0, directRetries) : 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const t0 = Date.now();
      try {
        const raw = await fetchJsonWithTimeout(provider.url, fetchImpl, timeoutMs);
        parsed = parseCaixaPayload(mod, raw, provider.fonte, { latencyMs: Date.now() - t0 });
        break;
      } catch (err) {
        if (attempt < maxAttempts) {
          if (!isCustomFetch) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
          }
          continue;
        }
        errors.push(`${provider.fonte}: ${err.message}`);
      }
    }
    if (parsed) break;
  }

  if (parsed) {
    const shouldProbeNext = !concurso && parsed.proximoConcurso && (
      probeNextContest ||
      (parsed.dataProximoConcurso && parsed.dataProximoConcurso <= getBrasiliaTodayIso() && isCaixaDrawWindowNow())
    );
    if (shouldProbeNext) {
      const nextUrl = `${CAIXA_DIRECT_BASE_URL}/${mod}/${parsed.proximoConcurso}`;
      const tNext = Date.now();
      try {
        const nextRaw = await fetchJsonWithTimeout(nextUrl, fetchImpl, Math.min(timeoutMs, 4000));
        const nextParsed = parseCaixaPayload(mod, nextRaw, 'caixa_oficial', { latencyMs: Date.now() - tNext });
        if (nextParsed.concurso === parsed.proximoConcurso) {
          parsed = nextParsed;
        }
      } catch {
        // Próximo concurso ainda não publicado pela Caixa (ex.: HTTP 500 esperado)
      }
    }

    cache.set(cacheKey, { ts: Date.now(), data: parsed });
    return parsed;
  }

  if (cached) {
    return cached.data;
  }
  throw new Error(`Falha em todos os provedores Caixa (${mod}): ${errors.join(' | ')}`);
}

async function fetchAllCaixaModalities({
  forceRefresh = false,
  probeNextContest = false,
  directOnly = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000
} = {}) {
  const results = await Promise.allSettled(
    CAIXA_MODALITIES.map((mod) =>
      fetchCaixaModality(mod, { forceRefresh, probeNextContest, directOnly, fetchImpl, timeoutMs })
    )
  );
  const items = [];
  const errors = [];
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled') {
      items.push(r.value);
    } else {
      errors.push({ modalidade: CAIXA_MODALITIES[idx], error: r.reason?.message || 'erro desconhecido' });
    }
  });
  return { items, errors };
}

async function fetchRecentCaixaDraws({
  count = 3,
  forceRefresh = false,
  probeNextContest = false,
  directOnly = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000
} = {}) {
  const base = await fetchAllCaixaModalities({
    forceRefresh,
    probeNextContest,
    directOnly,
    fetchImpl,
    timeoutMs
  });
  const allItems = [...base.items];

  if (count > 1 && base.items.length > 0) {
    const historyTasks = [];
    for (const item of base.items) {
      if (!item.concurso || item.concurso <= 1) continue;
      for (let offset = 1; offset < count; offset++) {
        const targetConc = item.concurso - offset;
        if (targetConc < 1) break;
        historyTasks.push(
          fetchCaixaModality(item.modalidade, {
            concurso: targetConc,
            forceRefresh: false,
            directOnly: true,
            directRetries: 1,
            fetchImpl,
            timeoutMs
          })
        );
      }
    }
    const settled = await Promise.allSettled(historyTasks);
    for (const r of settled) {
      if (r.status === 'fulfilled' && r.value) {
        allItems.push(r.value);
      }
    }
  }

  return { items: allItems, latest: base.items, errors: base.errors };
}

function buildScheduleDatesFrom(startIso, allowedDays, count = 4) {
  const [y, m, d] = startIso.split('-').map(Number);
  const cursor = new Date(y, m - 1, d);
  const list = [];
  for (let i = 0; i < 21 && list.length < count; i++) {
    if (allowedDays.includes(cursor.getDay())) {
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      list.push(iso);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return list;
}

async function getUpcomingCefDraws(game, { forceRefresh = false, fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const mod = GAME_TO_CAIXA_MOD[String(game || '').toLowerCase()] || 'quina';
  const cfg = MOD_DRAW_SCHEDULE[mod] || MOD_DRAW_SCHEDULE.quina;
  const todayIso = getBrasiliaTodayIso();

  let latest = null;
  let source = 'fallback';
  try {
    latest = await fetchCaixaModality(mod, { forceRefresh, fetchImpl, timeoutMs });
    source = latest.fonte;
  } catch {
    latest = null;
  }

  const startIso = latest?.dataProximoConcurso && latest.dataProximoConcurso >= todayIso
    ? latest.dataProximoConcurso
    : todayIso;
  const upcomingDates = buildScheduleDatesFrom(startIso, cfg.days, 4);
  const baseConcurso = latest?.proximoConcurso || (latest?.concurso ? latest.concurso + 1 : null);

  const draws = upcomingDates.map((iso, idx) => {
    const concursoNum = baseConcurso ? baseConcurso + idx : null;
    const br = iso.split('-').reverse().join('/');
    const codePrefix = mod === 'quina' ? 'quininha' : mod === 'megasena' ? 'megasena_cef' : mod === 'lotofacil' ? 'lotofacil' : 'federal_cef';
    return {
      id: `${codePrefix}_${iso}`,
      concurso: concursoNum,
      nome: concursoNum ? `${cfg.nomeBase} #${concursoNum} (${br})` : `${cfg.nomeBase} (${br})`,
      data: iso,
      hora: cfg.hora,
      fechamento: '19:00',
      fonte: source
    };
  });

  return {
    game: String(game || mod).toLowerCase(),
    modalidadeCaixa: mod,
    source,
    ultimoResultado: latest,
    draws
  };
}

function clearCaixaCache() {
  cache.clear();
}

module.exports = {
  CAIXA_DIRECT_BASE_URL,
  CAIXA_MODALITIES,
  GAME_TO_CAIXA_MOD,
  brDateToIso,
  getBrasiliaTodayIso,
  getBrasiliaNowHHMM,
  isCaixaDrawWindowNow,
  parseCaixaPayload,
  fetchCaixaModality,
  fetchAllCaixaModalities,
  fetchRecentCaixaDraws,
  getUpcomingCefDraws,
  clearCaixaCache
};
