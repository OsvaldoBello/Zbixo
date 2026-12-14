const CACHE_TTL_MS = 60 * 1000;
const cache = new Map();

function getBrasiliaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    dateISO: `${map.year}-${map.month}-${map.day}`,
    hhmm: `${hour}:${map.minute}`
  };
}

function getBrasiliaTodayIso() {
  return getBrasiliaParts().dateISO;
}

function getBrasiliaNowHHMM() {
  return getBrasiliaParts().hhmm;
}

function stripTags(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHourFromText(text) {
  const m = /\b(\d{1,2})[:h](\d{2})?\b/i.exec(text) || /\b(\d{1,2})\s*(?:horas|hs|h)\b/i.exec(text);
  if (!m) return null;
  const hh = String(Number(m[1])).padStart(2, '0');
  const mm = m[2] ? String(Number(m[2])).padStart(2, '0') : '00';
  return { hh, mm, hhmm: `${hh}:${mm}` };
}

function mapHeadingToCanonical(uf, headingText) {
  const upper = String(headingText || '').toUpperCase();
  const time = extractHourFromText(upper);
  const hh = time?.hh || '';

  if (upper.includes('FEDERAL')) {
    if (String(uf).toUpperCase() === 'RJ') {
      return { loteria: 'rio_federal', horarioCodigo: 'lt_federal_20', hora: '20:00', horarioNome: 'FEDERAL 20HS' };
    }
    return null;
  }

  switch (String(uf).toUpperCase()) {
    case 'RJ': {
      if (upper.includes('CORUJA') || hh === '21') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_21', hora: '21:20', horarioNome: 'LT PT RIO 21HS' };
      if (upper.includes('PTM') || hh === '11') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_11', hora: '11:20', horarioNome: 'PT RIO 11HS' };
      if (upper.includes('PTV') || hh === '16') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_16', hora: '16:20', horarioNome: 'PTV RIO 16HS' };
      if (upper.includes('PTN') || hh === '18') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_18', hora: '18:20', horarioNome: 'PTN RIO 18HS' };
      if (hh === '09') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_09', hora: '09:20', horarioNome: 'PT RIO 09HS' };
      if (hh === '14' || upper.includes('PT')) return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_14', hora: '14:20', horarioNome: 'PT RIO 14HS' };
      if (hh === '19') return { loteria: 'rio_federal', horarioCodigo: 'lt_ptrio_19', hora: '19:20', horarioNome: 'PT RIO 19HS' };
      return null;
    }
    case 'GO': {
      const isBoaSorte = upper.includes('BOA SORTE') || upper.includes('BOASORTE');
      const loteria = isBoaSorte ? 'boasorte' : 'look';
      const prefix = isBoaSorte ? 'lt_boasorte_' : 'lt_look_';
      const validHours = isBoaSorte ? ['09', '11', '14', '16', '18', '19', '21'] : ['07', '09', '11', '14', '16', '18', '19', '21', '23'];
      if (!validHours.includes(hh)) return null;
      return {
        loteria,
        horarioCodigo: `${prefix}${hh}`,
        hora: time?.hhmm || `${hh}:20`,
        horarioNome: `${isBoaSorte ? 'LT BOASORTE' : 'LT LOOK'} ${hh}HS`
      };
    }
    case 'BA': {
      const valid = ['10', '12', '15', '19', '21'];
      if (!valid.includes(hh)) return null;
      return { loteria: 'bahia', horarioCodigo: `lt_bahia_${hh}`, hora: `${hh}:00`, horarioNome: `LT BAHIA ${hh}HS` };
    }
    case 'CE': {
      if (upper.includes('15:45') || upper.includes('15H45')) return { loteria: 'lotece', horarioCodigo: 'lt_lotece_1545', hora: '15:45', horarioNome: 'LT LOTECE 15H45' };
      if (['10', '11'].includes(hh)) return { loteria: 'lotece', horarioCodigo: 'lt_lotece_10', hora: '10:00', horarioNome: 'LT LOTECE 10HS' };
      if (hh === '14') return { loteria: 'lotece', horarioCodigo: 'lt_lotece_14', hora: '14:00', horarioNome: 'LT LOTECE 14HS' };
      if (hh === '19') return { loteria: 'lotece', horarioCodigo: 'lt_lotece_19', hora: '19:00', horarioNome: 'LT LOTECE 19HS' };
      return null;
    }
    case 'PB': {
      if (upper.includes('CAMPINA') || (upper.includes('PB') && !upper.includes('LOTEP'))) {
        return null;
      }
      if (['09', '10', '12', '15', '18', '20'].includes(hh)) {
        return { loteria: 'lotep', horarioCodigo: `lt_lotep_${hh}`, hora: time?.hhmm || `${hh}:00`, horarioNome: `LT LOTEP ${hh}HS` };
      }
      return null;
    }
    case 'SP': {
      if (['08', '09', '10', '11', '12', '13', '15', '17', '18', '19', '20'].includes(hh) || upper.includes('BAND')) {
        const mappedH = upper.includes('BAND') ? '15' : hh;
        return { loteria: 'sp', horarioCodigo: `lt_sp_${mappedH}`, hora: time?.hhmm || `${mappedH}:00`, horarioNome: `LT PT SP ${mappedH}HS` };
      }
      return null;
    }
    case 'MG': {
      if (upper.includes('ALVORADA') || hh === '12') return { loteria: 'mg', horarioCodigo: 'lt_mg_12', hora: '12:00', horarioNome: 'LT MINAS 12HS (ALVORADA)' };
      if (upper.includes('SALV') || hh === '13') return { loteria: 'mg', horarioCodigo: 'lt_mg_13', hora: '13:00', horarioNome: 'LT MINAS 13HS (SALV)' };
      if (upper.includes('DIA') || hh === '15') return { loteria: 'mg', horarioCodigo: 'lt_mg_15', hora: '15:00', horarioNome: 'LT MINAS 15HS (DIA)' };
      if (upper.includes('NOITE') || hh === '19') return { loteria: 'mg', horarioCodigo: 'lt_mg_19', hora: '19:00', horarioNome: 'LT MINAS 19HS (NOITE)' };
      if (upper.includes('PREF') || hh === '21') return { loteria: 'mg', horarioCodigo: 'lt_mg_21', hora: '21:00', horarioNome: 'LT MINAS 21HS (PREF)' };
      return null;
    }
    case 'RS': {
      if (hh === '09') return { loteria: 'sorte', horarioCodigo: 'lt_sorte_09', hora: '09:00', horarioNome: 'LT SORTE 09HS' };
      if (hh === '11') return { loteria: 'sorte', horarioCodigo: 'lt_sorte_11', hora: '11:00', horarioNome: 'LT SORTE 11HS' };
      if (hh === '14') return { loteria: 'sorte', horarioCodigo: 'lt_sorte_14', hora: '14:00', horarioNome: 'LT SORTE 14HS' };
      if (['18', '19'].includes(hh)) return { loteria: 'sorte', horarioCodigo: 'lt_sorte_18', hora: '18:00', horarioNome: 'LT SORTE 18HS' };
      return null;
    }
    case 'DF': {
      if (['12', '14'].includes(hh)) return { loteria: 'capital', horarioCodigo: 'lt_capital_14', hora: time?.hhmm || '14:00', horarioNome: 'CAPITAL 14HS' };
      if (['18', '19', '20'].includes(hh)) return { loteria: 'capital', horarioCodigo: 'lt_capital_18', hora: time?.hhmm || '18:00', horarioNome: 'CAPITAL 18HS' };
      return null;
    }
    case 'NACIONAL': {
      if (['02', '08', '10', '12', '15', '17', '21', '23'].includes(hh)) {
        return { loteria: 'nacional', horarioCodigo: `lt_nacional_${hh}`, hora: `${hh}:00`, horarioNome: `LT NACIONAL ${hh}HS` };
      }
      return null;
    }
    default:
      return null;
  }
}

function extractPrizesFromTableHtml(tableHtml) {
  const prizes = [];
  const rowMatches = [...String(tableHtml || '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const rm of rowMatches) {
    const rowInner = rm[1];
    const rowText = stripTags(rowInner).toLowerCase();
    // Ignorar explicitamente linhas sintéticas Soma / Multiplicação
    if (rowText.includes('soma') || rowText.includes('mult')) continue;

    const cells = [...rowInner.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => stripTags(c[1]));
    if (cells.length < 2) continue;

    const posMatch = /^(\d{1,2})\s*[º°o]?$/.exec(cells[0]);
    const milharMatch = /\b(\d{4})\b/.exec(cells[1]);
    if (!posMatch || !milharMatch) continue;

    const pos = Number(posMatch[1]);
    if (pos >= 1 && pos <= 10) {
      prizes.push({ premio: pos, milhar: milharMatch[1] });
    }
  }
  prizes.sort((a, b) => a.premio - b.premio);
  return prizes;
}

function parseResultadoFacilHtml(html, uf, fallbackDate = getBrasiliaTodayIso()) {
  const out = [];
  const seen = new Set();
  const h3Matches = [...String(html || '').matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)];

  for (let i = 0; i < h3Matches.length; i++) {
    const match = h3Matches[i];
    const heading = stripTags(match[1]);
    const nextIdx = i + 1 < h3Matches.length ? h3Matches[i + 1].index : html.length;
    const block = html.slice(match.index, Math.min(nextIdx, match.index + 16000));

    const canonical = mapHeadingToCanonical(uf, heading);
    if (!canonical) continue;

    const tableMatch = /<table[\s\S]*?<\/table>/i.exec(block);
    if (!tableMatch) continue;

    const prizes = extractPrizesFromTableHtml(tableMatch[0]);
    if (prizes.length < 5) continue;

    const brDateMatch = /(\d{2})\/(\d{2})\/(\d{4})/.exec(block);
    const dataISO = brDateMatch
      ? `${brDateMatch[3]}-${brDateMatch[2]}-${brDateMatch[1]}`
      : fallbackDate;

    const dedupKey = `${dataISO}:${canonical.loteria}:${canonical.horarioCodigo}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      ...canonical,
      data: dataISO,
      milhares: prizes.map((p) => p.milhar),
      fonte: 'resultadofacil'
    });
  }

  return out;
}

function parseDeuNoPosteHtml(html, mode = 'nacional', fallbackDate = getBrasiliaTodayIso()) {
  const out = [];
  const seen = new Set();
  const h3Matches = [...String(html || '').matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)];
  const ufMode = mode === 'nacional' ? 'NACIONAL' : mode === 'lotep' ? 'PB' : mode === 'rs' ? 'RS' : 'RJ';

  for (let i = 0; i < h3Matches.length; i++) {
    const match = h3Matches[i];
    const heading = stripTags(match[1]);
    if (!/sorteio/i.test(heading)) continue;

    const nextIdx = i + 1 < h3Matches.length ? h3Matches[i + 1].index : html.length;
    const block = html.slice(match.index, Math.min(nextIdx, match.index + 14000));

    const canonical = mapHeadingToCanonical(ufMode, heading);
    if (!canonical) continue;

    const tableMatch = /<table[^>]*class="[^"]*resultado-tabela[^"]*"[\s\S]*?<\/table>/i.exec(block)
      || /<table[\s\S]*?<\/table>/i.exec(block);
    if (!tableMatch) continue;

    const prizes = extractPrizesFromTableHtml(tableMatch[0]);
    if (prizes.length < 5) continue;

    const timeTagMatch = /<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"/i.exec(block);
    const dataISO = timeTagMatch ? timeTagMatch[1] : fallbackDate;

    const dedupKey = `${dataISO}:${canonical.loteria}:${canonical.horarioCodigo}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      ...canonical,
      data: dataISO,
      milhares: prizes.map((p) => p.milhar),
      fonte: 'deunoposte'
    });
  }

  return out;
}

function parseBichoRsHtml(html, fallbackDate = getBrasiliaTodayIso()) {
  const out = [];
  const seen = new Set();
  const plain = stripTags(html);
  const blockMatches = [...plain.matchAll(/Resultado das (\d{1,2})h/gi)];

  for (let i = 0; i < blockMatches.length; i++) {
    const m = blockMatches[i];
    const hh = String(Number(m[1])).padStart(2, '0');
    const canonical = mapHeadingToCanonical('RS', `RS - ${hh}hs`);
    if (!canonical) continue;

    const nextIdx = i + 1 < blockMatches.length ? blockMatches[i + 1].index : plain.length;
    const block = plain.slice(m.index, nextIdx);
    const prizeMatches = [...block.matchAll(/\b([1-5])\s*[oº°]\s*:?\s*(\d{4})\b/gi)];
    const prizesByPos = new Map();
    for (const pm of prizeMatches) {
      const pos = Number(pm[1]);
      if (pos >= 1 && pos <= 5 && !prizesByPos.has(pos)) {
        prizesByPos.set(pos, pm[2]);
      }
    }
    if (prizesByPos.size < 5) continue;

    const milhares = [1, 2, 3, 4, 5].map((pos) => prizesByPos.get(pos));
    const dedupKey = `${fallbackDate}:${canonical.loteria}:${canonical.horarioCodigo}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    out.push({
      ...canonical,
      data: fallbackDate,
      milhares,
      fonte: 'bichors'
    });
  }

  return out;
}

async function fetchHtmlWithTimeout(url, fetchImpl = globalThis.fetch, timeoutMs = 6000) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch indisponível');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml'
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlPostWithTimeout(url, formParams, fetchImpl = globalThis.fetch, timeoutMs = 6000) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch indisponível');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'text/html,application/xhtml+xml'
      },
      body: new URLSearchParams(formParams).toString()
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const DEFAULT_RF_STATES = ['RJ', 'GO', 'BA', 'CE', 'PB', 'SP', 'MG', 'RS', 'DF'];

async function fetchAllLiveBicho({
  dateISO = getBrasiliaTodayIso(),
  states = DEFAULT_RF_STATES,
  forceRefresh = false,
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000
} = {}) {
  const cleanDate = String(dateISO || getBrasiliaTodayIso()).slice(0, 10);
  const todayISO = getBrasiliaTodayIso();
  const cacheKey = `${cleanDate}:${states.join(',')}`;
  const cached = cache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const isToday = cleanDate === todayISO;
  const tasks = [];

  for (const uf of states) {
    const url = isToday
      ? `https://www.resultadofacil.com.br/resultado-do-jogo-do-bicho/${uf}`
      : `https://www.resultadofacil.com.br/resultado-do-jogo-do-bicho/${uf}/do-dia/${cleanDate}`;
    tasks.push(
      fetchHtmlWithTimeout(url, fetchImpl, timeoutMs).then((html) => ({
        provider: `resultadofacil_${uf}`,
        items: parseResultadoFacilHtml(html, uf, cleanDate)
      }))
    );
  }

  if (isToday) {
    tasks.push(
      fetchHtmlWithTimeout('https://www.deunoposte.com.br/loteria-nacional', fetchImpl, timeoutMs).then((html) => ({
        provider: 'deunoposte_nacional',
        items: parseDeuNoPosteHtml(html, 'nacional', cleanDate)
      }))
    );
  }

  const settled = await Promise.allSettled(tasks);
  const allItems = [];
  const errors = [];
  let rjCount = 0;
  let pbCount = 0;
  let rsCount = 0;

  for (const res of settled) {
    if (res.status === 'fulfilled') {
      if (res.value.provider === 'resultadofacil_RJ') {
        rjCount = res.value.items.length;
      } else if (res.value.provider === 'resultadofacil_PB') {
        pbCount = res.value.items.length;
      } else if (res.value.provider === 'resultadofacil_RS') {
        rsCount = res.value.items.length;
      }
      allItems.push(...res.value.items);
    } else {
      errors.push(res.reason?.message || 'erro desconhecido');
    }
  }

  // Fallback DeuNoPoste RJ caso ResultadoFácil RJ falhe ou retorne vazio para hoje
  if (isToday && rjCount === 0) {
    try {
      const htmlRjBackup = await fetchHtmlWithTimeout('https://www.deunoposte.com.br/', fetchImpl, timeoutMs);
      allItems.push(...parseDeuNoPosteHtml(htmlRjBackup, 'rio', cleanDate));
    } catch (err) {
      errors.push(`deunoposte_rj_backup: ${err.message}`);
    }
  }

  // Fallback DeuNoPoste LOTEP (PB) caso ResultadoFácil PB falhe ou retorne vazio para hoje
  if (isToday && pbCount === 0) {
    try {
      const htmlPbBackup = await fetchHtmlWithTimeout('https://www.deunoposte.com.br/lotep', fetchImpl, timeoutMs);
      allItems.push(...parseDeuNoPosteHtml(htmlPbBackup, 'lotep', cleanDate));
    } catch (err) {
      errors.push(`deunoposte_lotep_backup: ${err.message}`);
    }
  }

  // Fallbacks RS (DeuNoPoste /bicho-rs hoje + BichoRS histórico/hoje) caso ResultadoFácil RS retorne vazio
  if (rsCount === 0) {
    if (isToday) {
      try {
        const htmlRsBackup = await fetchHtmlWithTimeout('https://www.deunoposte.com.br/bicho-rs', fetchImpl, timeoutMs);
        allItems.push(...parseDeuNoPosteHtml(htmlRsBackup, 'rs', cleanDate));
      } catch (err) {
        errors.push(`deunoposte_rs_backup: ${err.message}`);
      }
    }
    const hasSorte = allItems.some((item) => item.loteria === 'sorte' && item.data === cleanDate);
    if (!hasSorte) {
      try {
        const htmlBichoRs = await fetchHtmlPostWithTimeout(
          'https://bichors.com/resultadoscaixa/bicho/card.php',
          { getdate: cleanDate },
          fetchImpl,
          timeoutMs
        );
        allItems.push(...parseBichoRsHtml(htmlBichoRs, cleanDate));
      } catch (err) {
        errors.push(`bichors_backup: ${err.message}`);
      }
    }
  }

  // Deduplicar preservando primeiro resultado válido por (data, loteria, horarioCodigo)
  const deduped = [];
  const seen = new Set();
  for (const item of allItems) {
    if (item.data !== cleanDate) continue;
    const key = `${item.data}:${item.loteria}:${item.horarioCodigo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  const result = { date: cleanDate, items: deduped, errors };
  cache.set(cacheKey, { ts: Date.now(), data: result });
  return result;
}

function clearBichoCache() {
  cache.clear();
}

module.exports = {
  getBrasiliaTodayIso,
  getBrasiliaNowHHMM,
  parseResultadoFacilHtml,
  parseDeuNoPosteHtml,
  parseBichoRsHtml,
  fetchAllLiveBicho,
  clearBichoCache,
  DEFAULT_RF_STATES
};
