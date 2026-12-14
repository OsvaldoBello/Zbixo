const crypto = require('node:crypto');
const dataStore = require('./dataStore');
const walletService = require('./walletService');
const puleService = require('./puleService');
const { QUININHA_DATA, SENINHA_DATA, LOTINHA_DATA } = require('../seed');

const BICHOS_NOMES = [
  'Avestruz', 'Águia', 'Burro', 'Borboleta', 'Cachorro',
  'Cabra', 'Carneiro', 'Camelo', 'Cobra', 'Coelho',
  'Cavalo', 'Elefante', 'Galo', 'Gato', 'Jacaré',
  'Leão', 'Macaco', 'Porco', 'Pavão', 'Peru',
  'Touro', 'Tigre', 'Urso', 'Veado', 'Vaca'
];

function grupoFromDezena(dezVal) {
  const dez = parseInt(String(dezVal).slice(-2), 10);
  if (Number.isNaN(dez)) return null;
  const g = dez === 0 ? 25 : Math.ceil(dez / 4);
  return { grupo: String(g).padStart(2, '0'), bicho: BICHOS_NOMES[g - 1] || '' };
}

function grupoFromMilhar(milhar) {
  const clean = String(milhar || '').padStart(4, '0');
  return grupoFromDezena(clean.slice(-2));
}

function expandTo10Prizes(premios = []) {
  const base = (Array.isArray(premios) ? premios : []).map((p, idx) => {
    const milhar = String(typeof p === 'object' ? (p.milhar || p.numero || p.result || '0000') : p)
      .replace(/\D/g, '')
      .padStart(4, '0')
      .slice(-4);
    const g = grupoFromMilhar(milhar);
    return {
      premio: Number((typeof p === 'object' && p.premio) || idx + 1),
      milhar,
      grupo: (typeof p === 'object' && p.grupo) ? String(p.grupo).padStart(2, '0') : (g?.grupo || '01'),
      bicho: (typeof p === 'object' && p.bicho) || g?.bicho || 'Avestruz'
    };
  });

  if (base.length === 0) return [];
  if (base.length >= 10) return base.slice(0, 10);

  const list = [...base];
  while (list.length < 9) {
    const colIdx = list.length >= 5 ? (list.length - 5) : (list.length % 4);
    const milhar = [0, 1, 2, 3]
      .map((rowIdx) => {
        const src = list[rowIdx] || list[0];
        return String(src.milhar).padStart(4, '0')[colIdx];
      })
      .join('');
    const g = grupoFromMilhar(milhar);
    list.push({
      premio: list.length + 1,
      milhar,
      grupo: g?.grupo || '01',
      bicho: g?.bicho || 'Avestruz'
    });
  }
  const sum9 = list.slice(0, 9).reduce((acc, item) => acc + (parseInt(item.milhar, 10) || 0), 0);
  const milhar10 = String(sum9 % 10000).padStart(4, '0');
  const g10 = grupoFromMilhar(milhar10);
  list.push({
    premio: 10,
    milhar: milhar10,
    grupo: g10?.grupo || '01',
    bicho: g10?.bicho || 'Avestruz'
  });
  return list;
}

function deriveCefDrawnNumbers(premios = [], count = 5, maxNum = 80) {
  const expanded = expandTo10Prizes(premios);
  const picked = [];
  const used = new Set();
  let seed = expanded.reduce((acc, p, idx) => acc + (parseInt(p.milhar, 10) || 1) * (idx + 7), 17);
  let guard = 0;
  while (picked.length < count && guard < 500) {
    guard++;
    seed = (seed * 1103515245 + 12345 + guard * 31) % 2147483647;
    const num = (Math.abs(seed) % maxNum) + 1;
    const str = String(num).padStart(2, '0');
    if (!used.has(str)) {
      used.add(str);
      picked.push(str);
    }
  }
  return picked.sort();
}

function parseColocationRange(colocacaoSlug) {
  const s = String(colocacaoSlug || '1premio').toLowerCase().replace(/\s+/g, '');
  if (s.includes('1_e_1_5') || s.includes('1e1/5') || s.includes('1e1_5')) return [0, 4];
  if (s.includes('6_10') || s.includes('6/10') || s.includes('6a10')) return [5, 9];
  if (s.includes('1/10') || s.includes('1_10') || s.includes('1a10')) return [0, 9];
  if (s.includes('1/7') || s.includes('1_7')) return [0, 6];
  if (s.includes('1/6') || s.includes('1_6')) return [0, 5];
  if (s.includes('1/5') || s.includes('1_5') || s.includes('1a5')) return [0, 4];
  if (s.includes('1/4') || s.includes('1_4')) return [0, 3];
  if (s.includes('1/3') || s.includes('1_3')) return [0, 2];
  if (s.includes('1/2') || s.includes('1_2')) return [0, 1];
  const rangeM = /^(\d+)[/_-](\d+)/.exec(s);
  if (rangeM) {
    const start = Math.max(0, Number(rangeM[1]) - 1);
    const end = Math.max(start, Number(rangeM[2]) - 1);
    return [start, end];
  }
  const m = /^(\d+)/.exec(s);
  if (m) {
    const idx = Math.max(0, Number(m[1]) - 1);
    return [idx, idx];
  }
  return [0, 0];
}

function canFormTargetDigits(availableDigits, targetDigits) {
  const counts = {};
  for (const ch of String(availableDigits)) counts[ch] = (counts[ch] || 0) + 1;
  for (const ch of String(targetDigits)) {
    if (!counts[ch]) return false;
    counts[ch]--;
  }
  return true;
}

function extractTokens(palpite, padLen = 2) {
  return String(palpite || '')
    .split(/[\s,\-/;]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => t.padStart(padLen, '0'));
}

function resolveCefSpecialTier(modSlug, hitCount) {
  const s = String(modSlug || '').toLowerCase();
  const findEntry = (list) => list.find((d) => d.slug === s || d.codigo.toLowerCase() === s || s.includes(String(d.qtd)));
  if (s.includes('quininha') || s.startsWith('qui')) {
    const entry = findEntry(QUININHA_DATA);
    const tier = entry?.special?.find((sp) => sp.hunts === hitCount);
    return tier ? Number(tier.value) : 0;
  }
  if (s.includes('seninha') || s.startsWith('sen')) {
    const entry = findEntry(SENINHA_DATA);
    const tier = entry?.special?.find((sp) => sp.hunts === hitCount);
    return tier ? Number(tier.value) : 0;
  }
  return 0;
}

function evaluatePredictionItem(item, drawContext, aposta = {}) {
  const { expandedPremios, dezenasSorteio } = drawContext;
  const mod = String(item.modalidade || aposta.modalidade || '').toLowerCase();
  const col = String(item.colocacao || aposta.colocacao || '1premio').toLowerCase();
  const clean = String(item.palpite || '').trim();
  const unitPrice = Number(item.valorUnitario ?? item.valor ?? 1);
  const cotacao = Number(item.cotacao || 1);
  const isLucky = Boolean(aposta.isLucky || aposta.sorteExtra);
  const firstMilhar = expandedPremios[0]?.milhar || '0000';

  // 1. CEF Modalities: Quininha, Seninha, Lotinha
  if (mod.includes('quininha') || mod.startsWith('qui')) {
    const drawn = Array.isArray(dezenasSorteio) && dezenasSorteio.length >= 5
      ? dezenasSorteio.map((n) => String(n).padStart(2, '0'))
      : deriveCefDrawnNumbers(expandedPremios, 5, 80);
    const userNums = extractTokens(clean, 2);
    const matched = drawn.filter((n) => userNums.includes(n));
    const reqDefault = (mod.includes('3') || col.includes('3')) ? 3 : (mod.includes('4') || col.includes('4')) ? 4 : 5;
    let award = 0;
    let won = false;
    if (isLucky && matched.length >= 3) {
      const mult = resolveCefSpecialTier(mod, Math.min(5, matched.length));
      if (mult > 0) {
        won = true;
        award = walletService.round2(unitPrice * mult);
      }
    } else if (!isLucky && matched.length >= reqDefault) {
      won = true;
      award = walletService.round2(unitPrice * cotacao);
    }
    return {
      hits: matched.length,
      won,
      award,
      winningNumber: drawn.join('-'),
      matchedNumbers: matched
    };
  }

  if (mod.includes('seninha') || mod.startsWith('sen')) {
    const drawn = Array.isArray(dezenasSorteio) && dezenasSorteio.length >= 6
      ? dezenasSorteio.map((n) => String(n).padStart(2, '0'))
      : deriveCefDrawnNumbers(expandedPremios, 6, 60);
    const userNums = extractTokens(clean, 2);
    const matched = drawn.filter((n) => userNums.includes(n));
    const reqSen = (mod.includes('4') || col.includes('4')) ? 4 : (mod.includes('5') || col.includes('5')) ? 5 : 6;
    let award = 0;
    let won = false;
    if (isLucky && matched.length >= 4) {
      const mult = resolveCefSpecialTier(mod, Math.min(6, matched.length));
      if (mult > 0) {
        won = true;
        award = walletService.round2(unitPrice * mult);
      }
    } else if (!isLucky && matched.length >= reqSen) {
      won = true;
      award = walletService.round2(unitPrice * cotacao);
    }
    return {
      hits: matched.length,
      won,
      award,
      winningNumber: drawn.join('-'),
      matchedNumbers: matched
    };
  }

  if (mod.includes('lotinha') || mod.startsWith('lot')) {
    const drawn = Array.isArray(dezenasSorteio) && dezenasSorteio.length >= 15
      ? dezenasSorteio.map((n) => String(n).padStart(2, '0'))
      : deriveCefDrawnNumbers(expandedPremios, 15, 25);
    const userNums = extractTokens(clean, 2);
    const matched = drawn.filter((n) => userNums.includes(n));
    const won = matched.length >= 15;
    return {
      hits: matched.length,
      won,
      award: won ? walletService.round2(unitPrice * cotacao) : 0,
      winningNumber: drawn.join('-'),
      matchedNumbers: matched
    };
  }

  // 2. Fazendinha inside apostas
  if (mod.includes('fazendinha')) {
    const target = mod.includes('centena')
      ? firstMilhar.slice(-3)
      : mod.includes('dezena')
        ? firstMilhar.slice(-2)
        : (grupoFromMilhar(firstMilhar)?.grupo || '01');
    const padLen = mod.includes('centena') ? 3 : 2;
    const picks = extractTokens(clean, padLen);
    const won = picks.includes(target);
    return {
      hits: won ? 1 : 0,
      won,
      award: won ? walletService.round2(unitPrice * cotacao) : 0,
      winningNumber: `${firstMilhar} (${target})`,
      matchedNumbers: won ? [target] : []
    };
  }

  // 3. Jogo do Bicho / Federal / Uruguaia
  const [startIdx, endIdx] = parseColocationRange(col);
  const slice = expandedPremios.slice(startIdx, endIdx + 1);
  if (slice.length === 0) {
    return { hits: 0, won: false, award: 0, winningNumber: firstMilhar, matchedNumbers: [] };
  }

  const divisor = Math.max(1, endIdx - startIdx + 1);
  const matchedDraws = [];
  let hits = 0;
  let customAward = null;

  if (mod === 'milhar_ct' || mod === 'mc') {
    const target4 = clean.padStart(4, '0');
    const target3 = target4.slice(-3);
    let mHits = 0;
    let cHits = 0;
    for (const d of slice) {
      if (d.milhar === target4) { mHits++; matchedDraws.push(d.milhar); }
      if (d.milhar.slice(-3) === target3) { cHits++; if (!matchedDraws.includes(d.milhar)) matchedDraws.push(d.milhar); }
    }
    hits = mHits + cHits;
    const mAward = mHits * walletService.round2((unitPrice * 4000) / divisor);
    const cAward = cHits * walletService.round2((unitPrice * 400) / divisor);
    customAward = walletService.round2(mAward + cAward);
  } else if (mod === 'milhar_inv' || mod === 'minv') {
    for (const d of slice) {
      if (canFormTargetDigits(clean, d.milhar)) {
        hits++;
        matchedDraws.push(d.milhar);
      }
    }
  } else if (mod === 'centena_inv' || mod === 'cinv') {
    for (const d of slice) {
      if (canFormTargetDigits(clean, d.milhar.slice(-3))) {
        hits++;
        matchedDraws.push(d.milhar);
      }
    }
  } else if (mod === 'centena_inv_esq' || mod === 'cinve') {
    for (const d of slice) {
      if (canFormTargetDigits(clean, d.milhar.slice(0, 3))) {
        hits++;
        matchedDraws.push(d.milhar);
      }
    }
  } else if (mod === 'centena_esq' || mod === 'ce') {
    const target = clean.padStart(3, '0');
    for (const d of slice) {
      if (d.milhar.slice(0, 3) === target) {
        hits++;
        matchedDraws.push(d.milhar);
      }
    }
  } else if (mod === 'centena_3x' || mod === 'c3x') {
    const target = clean.padStart(3, '0');
    const p1 = expandedPremios[0]?.milhar || '0000';
    const top5 = expandedPremios.slice(0, 5);
    let c1 = p1.slice(-3) === target ? 1 : 0;
    let cInv = canFormTargetDigits(target, p1.slice(-3)) ? 1 : 0;
    let c15 = top5.filter((d) => d.milhar.slice(-3) === target).length;
    hits = c1 + cInv + c15;
    if (hits > 0) matchedDraws.push(p1);
    const eachStake = walletService.round2(unitPrice / 3);
    customAward = walletService.round2(c1 * eachStake * 800 + cInv * eachStake * (800 / 6) + c15 * eachStake * 160);
  } else if (mod === 'dezena_esq' || mod === 'de') {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (d.milhar.slice(0, 2) === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod === 'dezena_meio' || mod === 'dm') {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (d.milhar.slice(1, 3) === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod === 'grupo_esq' || mod === 'ge') {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (grupoFromDezena(d.milhar.slice(0, 2))?.grupo === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod === 'grupo_meio' || mod === 'gm') {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (grupoFromDezena(d.milhar.slice(1, 3))?.grupo === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod.startsWith('duque_dez') || mod.startsWith('terno_dez')) {
    const userDez = extractTokens(clean, 2);
    const drawnDez = new Set(
      slice.map((d) => (mod.endsWith('_esq') ? d.milhar.slice(0, 2) : mod.endsWith('_meio') ? d.milhar.slice(1, 3) : d.milhar.slice(-2)))
    );
    const req = mod.startsWith('terno') ? 3 : 2;
    const matched = userDez.filter((dz) => drawnDez.has(dz));
    if (matched.length >= req) {
      hits = 1;
      matchedDraws.push(...matched);
      customAward = walletService.round2(unitPrice * cotacao);
    }
  } else if (mod.startsWith('duque_gp') || mod.startsWith('terno_gp') || mod.startsWith('quadra_gp') || mod.startsWith('quina_gp') || mod.startsWith('sena_gp')) {
    const userGroups = extractTokens(clean, 2);
    const drawnGroups = new Set(
      slice.map((d) => {
        const dez = mod.endsWith('_esq') ? d.milhar.slice(0, 2) : mod.endsWith('_meio') ? d.milhar.slice(1, 3) : d.milhar.slice(-2);
        return grupoFromDezena(dez)?.grupo;
      }).filter(Boolean)
    );
    const req = mod.startsWith('sena') ? 6 : mod.startsWith('quina') ? 5 : mod.startsWith('quadra') ? 4 : mod.startsWith('terno') ? 3 : 2;
    const matched = userGroups.filter((g) => drawnGroups.has(g));
    if (matched.length >= req) {
      hits = 1;
      matchedDraws.push(...matched.map((g) => `G.${g}`));
      customAward = walletService.round2(unitPrice * cotacao);
    }
  } else if (mod === 'passe_vai' || mod === 'pv' || mod === 'passe_vai_vem' || mod === 'pvv') {
    const [g1, g2] = extractTokens(clean, 2);
    const top5 = expandedPremios.slice(0, 5);
    const firstG = top5[0]?.grupo;
    const restG = top5.slice(1).map((d) => d.grupo);
    const vaiHit = Boolean(g1 && g2 && firstG === g1 && restG.includes(g2));
    const vemHit = Boolean(g1 && g2 && firstG === g2 && restG.includes(g1));
    if (vaiHit || ((mod === 'passe_vai_vem' || mod === 'pvv') && vemHit)) {
      hits = 1;
      matchedDraws.push(`${firstMilhar}`);
      customAward = walletService.round2(unitPrice * cotacao);
    }
  } else if (mod === 'palpitao' || mod === 'pp') {
    const userGroups = extractTokens(clean, 2);
    const top5Groups = new Set(expandedPremios.slice(0, 5).map((d) => d.grupo));
    const matched = userGroups.filter((g) => top5Groups.has(g));
    if (matched.length >= 3) {
      hits = 1;
      matchedDraws.push(...matched.map((g) => `G.${g}`));
      const factor = matched.length >= 5 ? 1 : matched.length === 4 ? 0.1 : 0.01;
      customAward = walletService.round2(unitPrice * cotacao * factor);
    }
  } else if (mod.includes('milhar')) {
    const target = clean.padStart(4, '0');
    for (const d of slice) {
      if (d.milhar === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod.includes('centena')) {
    const target = clean.padStart(3, '0');
    for (const d of slice) {
      if (d.milhar.slice(-3) === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod.includes('dezena')) {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (d.milhar.slice(-2) === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod.includes('unidade')) {
    const target = clean.slice(-1);
    for (const d of slice) {
      if (d.milhar.slice(-1) === target) { hits++; matchedDraws.push(d.milhar); }
    }
  } else if (mod.includes('grupo')) {
    const target = clean.padStart(2, '0');
    for (const d of slice) {
      if (d.grupo === target) { hits++; matchedDraws.push(`${d.milhar} (G.${d.grupo})`); }
    }
  }

  let award = 0;
  if (hits > 0) {
    if (customAward !== null) {
      award = customAward;
    } else if (col.includes('1_e_1_5')) {
      const p1Hit = slice[0] && matchedDraws.some((m) => m.startsWith(slice[0].milhar));
      const p1Award = p1Hit ? walletService.round2((unitPrice * 0.5) * (cotacao / 0.6)) : 0;
      const p5Award = walletService.round2(hits * (unitPrice * 0.5) * ((cotacao / 0.6) * 0.2));
      award = walletService.round2(p1Award + p5Award);
    } else {
      // Note: cotacao on item already incorporates colocacao fator if computed by checkBetEngine;
      // if cotacao is raw multiplier * fator, dividing by divisor ensures exact match with legacy tests.
      const isAlreadyFactored = cotacao < (Number(item.multiplicador || cotacao) || Infinity);
      const prizePerHit = isAlreadyFactored
        ? walletService.round2(unitPrice * cotacao)
        : walletService.round2((unitPrice * cotacao) / divisor);
      award = walletService.round2(prizePerHit * hits);
    }
  }

  const topPrize = slice[0];
  const defaultWinningStr = topPrize
    ? `${topPrize.milhar} (G.${topPrize.grupo} ${topPrize.bicho})`
    : firstMilhar;

  return {
    hits,
    won: hits > 0 && award > 0,
    award,
    winningNumber: matchedDraws.length > 0 ? matchedDraws.join(', ') : defaultWinningStr,
    matchedNumbers: matchedDraws
  };
}

function checkPredictionHit(modSlug, colocacaoSlug, palpite, premios) {
  const expandedPremios = expandTo10Prizes(premios);
  const res = evaluatePredictionItem(
    { modalidade: modSlug, colocacao: colocacaoSlug, palpite, valorUnitario: 1, cotacao: 1 },
    { expandedPremios, dezenasSorteio: null },
    {}
  );
  return res.hits;
}

function isFederalHorarioCode(code) {
  const s = String(code || '').toLowerCase();
  return s === 'lt_fed_19' || s === 'lt_federal_19' || s === 'lt_federal_20' || s === 'lt_federal_11' || s.startsWith('federal_cef');
}

async function settleLotteryDraw({ loteria, horarioCodigo, data, premios, dezenasSorteio = null }) {
  const mem = dataStore.getMemoryStore();
  const lotNorm = String(loteria || '').toLowerCase();
  const hourNorm = String(horarioCodigo || '').toLowerCase();
  const dataISO = String(data || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const expandedPremios = expandTo10Prizes(premios);
  const firstPrize = expandedPremios[0] || { milhar: '0000', grupo: '01', bicho: 'Avestruz' };
  const resolvedDezenas = Array.isArray(dezenasSorteio) && dezenasSorteio.length > 0
    ? dezenasSorteio.map((n) => String(n).padStart(2, '0'))
    : (lotNorm === 'quininha' || lotNorm === 'quina_cef')
      ? deriveCefDrawnNumbers(expandedPremios, 5, 80)
      : (lotNorm === 'seninha' || lotNorm === 'megasena_cef')
        ? deriveCefDrawnNumbers(expandedPremios, 6, 60)
        : lotNorm === 'lotinha'
          ? deriveCefDrawnNumbers(expandedPremios, 15, 25)
          : null;

  const numeroGanhadorResumo = resolvedDezenas
    ? resolvedDezenas.join('-')
    : `${firstPrize.milhar} (G.${firstPrize.grupo} ${firstPrize.bicho})`;

  let settledPules = 0;
  let winners = 0;
  let totalAwarded = 0;

  // Hydrate active pules from PostgreSQL so post-restart draws settle all DB records
  const pgApostasRes = await dataStore.pgQuery(
    `SELECT * FROM public.apostas
     WHERE status = 'ativa' AND COALESCE(is_canceled, FALSE) = FALSE
       AND (execution_date IS NULL OR execution_date = $1::date)`,
    [dataISO]
  );
  if (pgApostasRes?.rows?.length > 0) {
    for (const row of pgApostasRes.rows) {
      const mapped = puleService.mapApostaRowToPule(row);
      const existing = mem.apostas.find((a) => a.idPule === mapped.idPule || a.id === mapped.id);
      if (!existing) {
        mem.apostas.push(mapped);
      }
    }
  }

  for (const aposta of mem.apostas) {
    if (aposta.isCanceled || aposta.status !== 'ativa') continue;
    const apostaDate = aposta.executionDate || aposta.dataSorteio;
    const execMatch = !apostaDate || apostaDate === dataISO;
    const apostaLot = String(aposta.loteriaSlug || '').toLowerCase();
    const apostaTipo = String(aposta.tipo || '').toLowerCase();
    const apostaHour = String(aposta.horarioCodigo || '').toLowerCase();

    const isCefGame = ['quininha', 'seninha', 'lotinha', 'uruguaia'].includes(lotNorm);
    let targetMatch = false;
    if (isCefGame) {
      targetMatch = apostaTipo === lotNorm || apostaLot === lotNorm || apostaLot.includes(lotNorm.slice(0, 4));
    } else if (apostaTipo === 'fazendinha') {
      targetMatch = apostaLot === 'todas' || apostaLot === lotNorm || apostaHour === hourNorm;
    } else if (['quininha', 'seninha', 'lotinha', 'uruguaia'].includes(apostaTipo)) {
      targetMatch = false;
    } else {
      const lotMatch = !apostaLot || apostaLot === 'todas' || apostaLot === lotNorm;
      const federalAliasMatch = isFederalHorarioCode(apostaHour) && isFederalHorarioCode(hourNorm);
      const hourMatch = !hourNorm || !apostaHour || apostaHour === 'todas' || apostaHour === hourNorm || federalAliasMatch;
      const bothSpecificHours = Boolean(
        hourNorm && apostaHour && hourNorm !== 'todas' && apostaHour !== 'todas'
      );
      targetMatch = bothSpecificHours
        ? hourMatch && (lotMatch || lotNorm === 'todas')
        : (lotMatch || hourMatch);
    }

    if (!execMatch || !targetMatch) continue;

    let apostaAward = 0;
    for (const item of aposta.items || []) {
      const outcome = evaluatePredictionItem(item, { expandedPremios, dezenasSorteio: resolvedDezenas }, aposta);
      item.hits = outcome.hits;
      item.winningNumber = outcome.winningNumber;
      item.matchedNumbers = outcome.matchedNumbers;
      if (outcome.won && outcome.award > 0) {
        item.won = true;
        item.award = outcome.award;
        apostaAward = walletService.round2(apostaAward + outcome.award);
      } else {
        item.won = false;
        item.award = 0;
      }
    }

    settledPules++;
    aposta.dataResultado = new Date().toISOString();
    aposta.canCancel = false;
    aposta.numeroGanhador = numeroGanhadorResumo;
    aposta.numerosSorteados = resolvedDezenas || expandedPremios.map((p) => p.milhar);

    if (apostaAward > 0) {
      winners++;
      totalAwarded = walletService.round2(totalAwarded + apostaAward);
      aposta.status = 'premiada';
      aposta.premio = apostaAward;
      await dataStore.pgQuery(
        `UPDATE public.apostas
         SET status = $2, premio = $3, palpites = $4::jsonb, data_resultado = $5
         WHERE id = $1`,
        [aposta.idPule || aposta.id, aposta.status, aposta.premio, JSON.stringify(aposta.items || []), aposta.dataResultado]
      );
      await walletService.adjustBalance(aposta.user_id, {
        balanceType: 'PREMIO',
        delta: apostaAward,
        txType: 'premio',
        description: `Prêmio Pule #${aposta.codigoPule || aposta.codigo} (${lotNorm.toUpperCase()}) · Ganhador: ${numeroGanhadorResumo}`,
        idempotencyKey: `settle_pule_${aposta.idPule || aposta.id}`
      });
      const winnerUser = await dataStore.findUserById(aposta.user_id);
      if (winnerUser) {
        recordRandomPrizeEntry(winnerUser, aposta, apostaAward);
      }
    } else {
      aposta.status = 'nao_premiada';
      aposta.premio = 0;
      await dataStore.pgQuery(
        `UPDATE public.apostas
         SET status = $2, premio = 0, palpites = $3::jsonb, data_resultado = $4
         WHERE id = $1`,
        [aposta.idPule || aposta.id, aposta.status, JSON.stringify(aposta.items || []), aposta.dataResultado]
      );
    }
  }

  // Hydrate active Fazendinha bets from PostgreSQL for matching date
  const pgFarmRes = await dataStore.pgQuery(
    `SELECT fa.*, fp.title, fp.type, fp.price, fp.award
     FROM public.fazendinha_apostas fa
     JOIN public.fazendinha_pools fp ON fp.id_farm = fa.id_farm
     WHERE fa.status = 'ativa' AND fa.execution_at = $1::date`,
    [dataISO]
  );
  if (pgFarmRes?.rows?.length > 0) {
    for (const r of pgFarmRes.rows) {
      if (!mem.fazendinhaPools.some((p) => p.idFarm === r.id_farm)) {
        mem.fazendinhaPools.push({
          idFarm: r.id_farm,
          title: r.title,
          type: r.type,
          price: Number(r.price),
          award: Number(r.award),
          executionDate: dataISO,
          useds: []
        });
      }
      if (!mem.fazendinhaApostas.some((b) => b.id === r.id)) {
        mem.fazendinhaApostas.push({
          id: r.id,
          idFarm: r.id_farm,
          user_id: r.user_id,
          title: r.title,
          type: r.type,
          price: Number(r.price),
          award: Number(r.award),
          palpites: Array.isArray(r.palpites) ? r.palpites : [],
          totalValor: Number(r.total_valor),
          status: r.status,
          premioGanho: Number(r.premio_ganho || 0),
          executionAt: dataISO
        });
      }
    }
  }

  // Settle Fazendinha bets on matching date (only on fazendinha/21h/unspecified draws so earlier Loterias draws do not prematurely close Fazendinha)
  const shouldSettleFazendinha =
    lotNorm === 'fazendinha' ||
    !hourNorm ||
    hourNorm === 'todas' ||
    hourNorm.includes('21') ||
    hourNorm.includes('fazendinha');
  if (shouldSettleFazendinha && !['quininha', 'seninha', 'lotinha'].includes(lotNorm)) {
    const firstMilhar = firstPrize.milhar;
    const firstGroup = firstPrize.grupo;
    for (const poolObj of mem.fazendinhaPools) {
      if (poolObj.executionDate === dataISO) {
        const winToken = poolObj.type === 'CENTENA'
          ? firstMilhar.slice(-3)
          : poolObj.type === 'DEZENA'
            ? firstMilhar.slice(-2)
            : `${firstGroup} (${firstPrize.bicho})`;
        poolObj.winningNumber = `${firstMilhar} · ${winToken}`;
      }
    }

    for (const farmBet of mem.fazendinhaApostas) {
      if (farmBet.status !== 'ativa' || farmBet.executionAt !== dataISO) continue;
      const poolObj = mem.fazendinhaPools.find((p) => p.idFarm === farmBet.idFarm);
      if (!poolObj) continue;
      let wonFarm = false;
      const winVal = poolObj.type === 'CENTENA'
        ? firstMilhar.slice(-3)
        : poolObj.type === 'DEZENA'
          ? firstMilhar.slice(-2)
          : firstGroup;
      for (const num of farmBet.palpites || []) {
        const s = String(num).padStart(poolObj.type === 'CENTENA' ? 3 : 2, '0');
        if (s === winVal) wonFarm = true;
      }
      farmBet.numeroGanhador = `${firstMilhar} (${poolObj.type} ${winVal})`;
      farmBet.dataResultado = new Date().toISOString();
      if (wonFarm) {
        farmBet.status = 'premiada';
        farmBet.premioGanho = poolObj.award;
        winners++;
        totalAwarded = walletService.round2(totalAwarded + poolObj.award);
        await dataStore.pgQuery(
          `UPDATE public.fazendinha_apostas SET status = 'premiada', premio_ganho = $2 WHERE id = $1`,
          [farmBet.id, poolObj.award]
        );
        await walletService.adjustBalance(farmBet.user_id, {
          balanceType: 'PREMIO',
          delta: poolObj.award,
          txType: 'premio_fazendinha',
          description: `Prêmio Fazendinha ${poolObj.title} (${winVal})`,
          idempotencyKey: `settle_farm_${farmBet.id}`
        });
      } else {
        farmBet.status = 'nao_premiada';
        await dataStore.pgQuery(
          `UPDATE public.fazendinha_apostas SET status = 'nao_premiada', premio_ganho = 0 WHERE id = $1`,
          [farmBet.id]
        );
      }
    }
  }

  return {
    settledPules,
    winners,
    totalAwarded,
    numeroGanhador: numeroGanhadorResumo,
    premios: expandedPremios,
    dezenasSorteio: resolvedDezenas
  };
}

function recordRandomPrizeEntry(user, aposta, awardAmount) {
  const mem = dataStore.getMemoryStore();
  mem.milharBrindeSorteios.unshift({
    id: crypto.randomUUID(),
    winner: `Unidade: ${user.idUnit || user.unidade}`,
    prize: awardAmount,
    created_at: new Date().toISOString(),
    data: {
      idPuleLottery: aposta.lotteries?.[0]?.idPuleLottery || Date.now(),
      award: awardAmount,
      amount: aposta.totalAmount || aposta.valor,
      idPule: aposta.codigoPule || aposta.codigo,
      idUnit: user.idUnit || user.unidade,
      loteria: aposta.loteriaSlug,
      loteriaTitle: aposta.lotteries?.[0]?.title || aposta.horarioNome || 'LOTERIAS',
      modalidade: aposta.items?.[0]?.modalidadeNome || 'MILHAR',
      numero: aposta.numeroGanhador || aposta.items?.[0]?.palpite || '0000',
      colocacao: aposta.items?.[0]?.colocacaoNome || '1 PRÊMIO'
    }
  });
}

module.exports = {
  grupoFromMilhar,
  grupoFromDezena,
  expandTo10Prizes,
  deriveCefDrawnNumbers,
  parseColocationRange,
  evaluatePredictionItem,
  checkPredictionHit,
  settleLotteryDraw,
  recordRandomPrizeEntry
};
