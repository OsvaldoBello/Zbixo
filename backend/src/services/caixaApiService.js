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
  federal: { nomeBase: 'LOTERIA FEDERAL CEF', days: [3, 6], hora: '20:00' }
};

const CACHE_TTL_MS = 120 * 1000;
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

async function fetchJsonWithTimeout(url, fetchImpl = globalThis.fetch, timeoutMs = 6000) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch indisponível no ambiente');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ZBIXO-Realtime/1.0',
        Accept: 'application/json'
      }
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

function parseCaixaPayload(modalidade, raw, fonte = 'caixa_oficial') {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`Payload vazio para ${modalidade}`);
  }
  const mod = String(modalidade).toLowerCase();
  const concurso = Number(raw.numero ?? raw.concurso ?? 0) || null;
  const dataApuracao = brDateToIso(raw.dataApuracao ?? raw.data);
  const dataProximoConcurso = brDateToIso(raw.dataProximoConcurso);
  const proximoConcurso = Number(raw.numeroConcursoProximo ?? (concurso ? concurso + 1 : 0)) || null;
  const valorEstimadoProximo = Number(raw.valorEstimadoProximoConcurso ?? raw.valorEstimado ?? 0) || 0;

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

  if (mod === 'federal') {
    const bilhetesFederais = rawDezenas.slice(0, 5).map((b) => String(b).replace(/\D/g, '').padStart(6, '0'));
    const milhares = bilhetesFederais.map((b) => b.slice(-4));
    return {
      modalidade: 'federal',
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_federal_20',
      horarioNome: concurso ? `FEDERAL #${concurso}` : 'LOTERIA FEDERAL CEF',
      fonte,
      concurso,
      dataApuracao: dataApuracao || getBrasiliaTodayIso(),
      hora: '20:00',
      proximoConcurso,
      dataProximoConcurso,
      valorEstimadoProximo,
      bilhetesFederais,
      milhares,
      dezenas: bilhetesFederais,
      acumulado: Boolean(raw.acumulado)
    };
  }

  const dezenas = rawDezenas
    .map((d) => String(d).replace(/\D/g, '').padStart(2, '0'))
    .sort((a, b) => Number(a) - Number(b));

  const loteriaSlug = mod === 'quina' ? 'quininha' : mod === 'megasena' ? 'seninha' : 'lotinha';
  const nomeMap = {
    quina: 'QUINA CEF (QUININHA)',
    megasena: 'MEGA-SENA CEF (SENINHA)',
    lotofacil: 'LOTOFÁCIL CEF (LOTINHA)'
  };

  return {
    modalidade: mod,
    loteriaSlug,
    horarioCodigo: `${loteriaSlug}_${dataApuracao || getBrasiliaTodayIso()}`,
    horarioNome: concurso ? `${nomeMap[mod]} #${concurso}` : nomeMap[mod],
    fonte,
    concurso,
    dataApuracao: dataApuracao || getBrasiliaTodayIso(),
    hora: '20:00',
    proximoConcurso,
    dataProximoConcurso,
    valorEstimadoProximo,
    dezenas,
    milhares: deriveMilharesFromDezenas(dezenas, concurso || 1),
    acumulado: Boolean(raw.acumulado)
  };
}

function buildProviderList(modalidade, concurso) {
  const mod = String(modalidade).toLowerCase();
  const suffixCaixa = concurso ? `/${concurso}` : '';
  const suffixGuidi = concurso ? `/${concurso}` : '/ultimo';
  const suffixMirror = concurso ? `/${concurso}` : '/latest';

  return [
    {
      fonte: 'caixa_oficial',
      url: `https://servicebus2.caixa.gov.br/portaldeloterias/api/${mod}${suffixCaixa}`
    },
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

async function fetchCaixaModality(modalidade, { concurso = null, forceRefresh = false, fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const mod = GAME_TO_CAIXA_MOD[String(modalidade || '').toLowerCase()] || String(modalidade || '').toLowerCase();
  if (!CAIXA_MODALITIES.includes(mod)) {
    throw new Error(`Modalidade Caixa não suportada: ${modalidade}`);
  }

  const cacheKey = `${mod}:${concurso || 'latest'}`;
  const cached = cache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const providers = buildProviderList(mod, concurso);
  const errors = [];
  for (const provider of providers) {
    try {
      const raw = await fetchJsonWithTimeout(provider.url, fetchImpl, timeoutMs);
      const parsed = parseCaixaPayload(mod, raw, provider.fonte);
      cache.set(cacheKey, { ts: Date.now(), data: parsed });
      return parsed;
    } catch (err) {
      errors.push(`${provider.fonte}: ${err.message}`);
    }
  }

  if (cached) {
    return cached.data;
  }
  throw new Error(`Falha em todos os provedores Caixa (${mod}): ${errors.join(' | ')}`);
}

async function fetchAllCaixaModalities({ forceRefresh = false, fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const results = await Promise.allSettled(
    CAIXA_MODALITIES.map((mod) => fetchCaixaModality(mod, { forceRefresh, fetchImpl, timeoutMs }))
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
  CAIXA_MODALITIES,
  GAME_TO_CAIXA_MOD,
  brDateToIso,
  getBrasiliaTodayIso,
  parseCaixaPayload,
  fetchCaixaModality,
  fetchAllCaixaModalities,
  getUpcomingCefDraws,
  clearCaixaCache
};
