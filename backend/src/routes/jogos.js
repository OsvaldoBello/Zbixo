const router = require('express').Router();
const pool = require('../db');
const dataStore = require('../services/dataStore');
const caixaApiService = require('../services/caixaApiService');
const realtimeSyncService = require('../services/realtimeSyncService');
const {
  LOTERIAS_SEED,
  HORARIOS_SEED,
  COLOCACOES_SEED,
  MODALIDADES_SEED,
  ALL_DAYS,
  FEDERAL_DAYS,
} = require('../seed');

const ROUNDING_RULE = {
  casasDecimais: 2,
  estrategia: 'truncamento_centavos',
  descricao:
    "Valores divididos no modo 'todos' são truncados em 2 casas decimais; o prêmio estimado é calculado sobre o valor unitário efetivo por palpite."
};

const COLOCACOES_CATALOG = COLOCACOES_SEED.map((c) => ({ ...c }));

const MULTI_GROUP_COLOCACOES = ['1_2premio', '1_3premio', '1_4premio', '1_5premio', '1premio', '1_10premio'];
const PASSE_COLOCACOES = ['1_5premio', '1premio'];

const MODALIDADES_CATALOG = MODALIDADES_SEED.map((def) => {
  const colocacoesOverride =
    def.slug === 'duque_gp' || def.slug === 'terno_gp' || def.slug === 'quadra_gp' || def.slug === 'quina_gp'
      ? MULTI_GROUP_COLOCACOES
      : def.slug === 'terno_dez'
        ? MULTI_GROUP_COLOCACOES
        : def.slug === 'duque_dez' || def.slug === 'duque_dez_esq' || def.slug === 'duque_dez_meio'
          ? ['1_5premio', '6_10premio', '1premio', '1_10premio']
          : def.slug === 'terno_dez_seco'
            ? ['1_3premio', '1_5premio', '1premio']
            : def.slug === 'passe_vai' || def.slug === 'passe_vai_vem' || def.slug === 'palpitao'
              ? PASSE_COLOCACOES
              : def.colocacoes;

  return {
    slug: def.slug,
    codigo: def.codigo || def.slug.toUpperCase(),
    categoria: def.categoria,
    nome: def.nome,
    multiplicador: def.multiplicador,
    digitos_por_palpite: def.digitos_por_palpite,
    qtd_palpites_min: def.qtd_palpites_min ?? 1,
    qtd_palpites_max: def.qtd_palpites_max ?? 50,
    numero_min: def.numero_min ?? 0,
    numero_max: def.numero_max ?? 99,
    separador: def.separador ?? '',
    aceita_invertida: Boolean(def.aceita_invertida),
    valor_minimo: def.valor_minimo ?? 0.1,
    valor_maximo: def.valor_maximo ?? 1000.0,
    limite_risco: def.limite_risco ?? 50000.0,
    colocacoes_permitidas: colocacoesOverride,
    regras: {
      tipo: def.categoria,
      permiteCombinacao: Boolean(def.aceita_invertida || (def.qtd_palpites_min ?? 1) > 1),
      ...(def.regras || {})
    },
    ativo: true,
    ordem: def.ordem
  };
});

const LOTERIAS_CATALOG = LOTERIAS_SEED.map((l) => ({ ...l, ativo: true }));
const HORARIOS_CATALOG = HORARIOS_SEED.map((h) => ({ ...h }));

const BICHOS_CATALOG = [
  { grupo: 1, nome: 'Avestruz', dezenas: ['01', '02', '03', '04'], img: '/img/01.webp' },
  { grupo: 2, nome: 'Águia', dezenas: ['05', '06', '07', '08'], img: '/img/02.webp' },
  { grupo: 3, nome: 'Burro', dezenas: ['09', '10', '11', '12'], img: '/img/03.webp' },
  { grupo: 4, nome: 'Borboleta', dezenas: ['13', '14', '15', '16'], img: '/img/04.webp' },
  { grupo: 5, nome: 'Cachorro', dezenas: ['17', '18', '19', '20'], img: '/img/05.webp' },
  { grupo: 6, nome: 'Cabra', dezenas: ['21', '22', '23', '24'], img: '/img/06.webp' },
  { grupo: 7, nome: 'Carneiro', dezenas: ['25', '26', '27', '28'], img: '/img/07.webp' },
  { grupo: 8, nome: 'Camelo', dezenas: ['29', '30', '31', '32'], img: '/img/08.webp' },
  { grupo: 9, nome: 'Cobra', dezenas: ['33', '34', '35', '36'], img: '/img/09.webp' },
  { grupo: 10, nome: 'Coelho', dezenas: ['37', '38', '39', '40'], img: '/img/10.webp' },
  { grupo: 11, nome: 'Cavalo', dezenas: ['41', '42', '43', '44'], img: '/img/11.webp' },
  { grupo: 12, nome: 'Elefante', dezenas: ['45', '46', '47', '48'], img: '/img/12.webp' },
  { grupo: 13, nome: 'Galo', dezenas: ['49', '50', '51', '52'], img: '/img/13.webp' },
  { grupo: 14, nome: 'Gato', dezenas: ['53', '54', '55', '56'], img: '/img/14.webp' },
  { grupo: 15, nome: 'Jacaré', dezenas: ['57', '58', '59', '60'], img: '/img/15.webp' },
  { grupo: 16, nome: 'Leão', dezenas: ['61', '62', '63', '64'], img: '/img/16.webp' },
  { grupo: 17, nome: 'Macaco', dezenas: ['65', '66', '67', '68'], img: '/img/17.webp' },
  { grupo: 18, nome: 'Porco', dezenas: ['69', '70', '71', '72'], img: '/img/18.webp' },
  { grupo: 19, nome: 'Pavão', dezenas: ['73', '74', '75', '76'], img: '/img/19.webp' },
  { grupo: 20, nome: 'Peru', dezenas: ['77', '78', '79', '80'], img: '/img/20.webp' },
  { grupo: 21, nome: 'Touro', dezenas: ['81', '82', '83', '84'], img: '/img/21.webp' },
  { grupo: 22, nome: 'Tigre', dezenas: ['85', '86', '87', '88'], img: '/img/22.webp' },
  { grupo: 23, nome: 'Urso', dezenas: ['89', '90', '91', '92'], img: '/img/23.webp' },
  { grupo: 24, nome: 'Veado', dezenas: ['93', '94', '95', '96'], img: '/img/24.webp' },
  { grupo: 25, nome: 'Vaca', dezenas: ['97', '98', '99', '00'], img: '/img/25.webp' },
];

const HOROSCOPO_SIGNS = [
  {
    sign: 'aries', aliases: ['aries'], nome: 'Áries', emoji: '♈', grupo: 5,
    description: 'Energia em alta para decisões rápidas. O Cachorro traz proteção e boas surpresas nas dezenas 17 a 20.'
  },
  {
    sign: 'touro', aliases: ['touro', 'taurus'], nome: 'Touro', emoji: '♉', grupo: 25,
    description: 'Dia favorável para estabilidade e escolhas firmes. A Vaca favorece palpites na reta final do grupo.'
  },
  {
    sign: 'gemeos', aliases: ['gemeos', 'gemini'], nome: 'Gêmeos', emoji: '♊', grupo: 11,
    description: 'Comunicação afiada e intuição ágil. O Cavalo aponta movimento positivo nas extrações do meio do dia.'
  },
  {
    sign: 'cancer', aliases: ['cancer'], nome: 'Câncer', emoji: '♋', grupo: 10,
    description: 'Sensibilidade aguçada para sinais cotidianos. O Coelho traz sorte discreta e constante.'
  },
  {
    sign: 'leao', aliases: ['leao', 'leo'], nome: 'Leão', emoji: '♌', grupo: 16,
    description: 'Confiança e protagonismo em destaque. O Leão ilumina apostas principais no 1º prêmio.'
  },
  {
    sign: 'virgem', aliases: ['virgem', 'virgo'], nome: 'Virgem', emoji: '♍', grupo: 12,
    description: 'Atenção aos detalhes e estratégia calculada. O Elefante recompensa a paciência.'
  },
  {
    sign: 'libra', aliases: ['libra'], nome: 'Libra', emoji: '♎', grupo: 13,
    description: 'Equilíbrio entre razão e palpite. O Galo anuncia boas oportunidades logo cedo.'
  },
  {
    sign: 'escorpiao', aliases: ['escorpiao', 'scorpio'], nome: 'Escorpião', emoji: '♏', grupo: 9,
    description: 'Intuição profunda e foco estratégico. A Cobra favorece combinações certeiras.'
  },
  {
    sign: 'sagitario', aliases: ['sagitario', 'sagittarius'], nome: 'Sagitário', emoji: '♐', grupo: 15,
    description: 'Otimismo e visão ampla para arriscar com medida. O Jacaré traz sorte nos horários noturnos.'
  },
  {
    sign: 'capricornio', aliases: ['capricornio', 'capricorn'], nome: 'Capricórnio', emoji: '♑', grupo: 21,
    description: 'Persistência e disciplina geram frutos. O Touro fortalece palpites consistentes.'
  },
  {
    sign: 'aquario', aliases: ['aquario', 'aquarius'], nome: 'Aquário', emoji: '♒', grupo: 14,
    description: 'Criatividade e escolhas fora do óbvio. O Gato favorece surpresinhas e dezenas alternadas.'
  },
  {
    sign: 'peixes', aliases: ['peixes', 'pisces'], nome: 'Peixes', emoji: '♓', grupo: 23,
    description: 'Sonhos e pressentimentos em sintonia. O Urso protege os palpites da noite.'
  }
];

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

function usesFullMultiplierForCategory(categoria) {
  return ['quininha', 'seninha', 'lotinha', 'fazendinha'].includes(categoria);
}

function buildFallbackCatalogData() {
  const colocacoesBySlug = new Map(COLOCACOES_CATALOG.map((c) => [c.slug, c]));
  const tabela = [];

  for (const mod of MODALIDADES_CATALOG) {
    const fullMult = usesFullMultiplierForCategory(mod.categoria);
    for (const colSlug of mod.colocacoes_permitidas) {
      const col = colocacoesBySlug.get(colSlug);
      if (!col) continue;
      const fatorEfetivo = fullMult ? 1.0 : col.fator;
      const cotacao = Number((mod.multiplicador * fatorEfetivo).toFixed(2));
      tabela.push({
        modalidade: mod.slug,
        modalidade_slug: mod.slug,
        modalidadeNome: mod.nome,
        categoria: mod.categoria,
        colocacao: col.slug,
        colocacao_slug: col.slug,
        colocacaoNome: col.nome,
        multiplicadorBase: mod.multiplicador,
        fator: fatorEfetivo,
        divisor: col.divisor,
        cotacao,
        limiteAposta: mod.valor_maximo,
        premioMaximo: mod.limite_risco
      });
    }
  }

  return {
    source: 'fallback',
    modalidades: MODALIDADES_CATALOG,
    colocacoes: COLOCACOES_CATALOG,
    tabela
  };
}

async function loadCatalogData() {
  const modRes = await safeQuery(
    `SELECT id, slug, codigo, categoria, nome, multiplicador, digitos_por_palpite,
            qtd_palpites_min, qtd_palpites_max, numero_min, numero_max,
            separador, aceita_invertida, valor_minimo, valor_maximo,
            limite_risco, regras, ativo, ordem
     FROM modalidades
     WHERE ativo = TRUE
     ORDER BY ordem ASC, nome ASC`
  );
  const colRes = await safeQuery(
    `SELECT id, slug, nome, premio_inicio, premio_fim, divisor, fator, ordem, ativo
     FROM colocacoes
     WHERE ativo = TRUE
     ORDER BY ordem ASC`
  );
  const mcRes = await safeQuery(
    `SELECT m.slug AS modalidade_slug, m.nome AS modalidade_nome, m.categoria,
            m.multiplicador AS multiplicador_base, m.valor_maximo, m.limite_risco,
            c.slug AS colocacao_slug, c.nome AS colocacao_nome, c.fator, c.divisor,
            mc.cotacao, mc.limite_aposta, mc.premio_maximo
     FROM modalidade_colocacoes mc
     JOIN modalidades m ON m.id = mc.modalidade_id
     JOIN colocacoes c ON c.id = mc.colocacao_id
     WHERE mc.ativo = TRUE AND m.ativo = TRUE AND c.ativo = TRUE
     ORDER BY m.ordem ASC, c.ordem ASC`
  );

  if (!modRes?.rows?.length || !colRes?.rows?.length) {
    return buildFallbackCatalogData();
  }

  const colocacoes = colRes.rows.map((c) => ({
    slug: c.slug,
    nome: c.nome,
    premio_inicio: Number(c.premio_inicio),
    premio_fim: Number(c.premio_fim),
    divisor: Number(c.divisor),
    fator: Number(c.fator),
    ordem: Number(c.ordem)
  }));

  const allowedByModalidade = new Map();
  const tabela = [];

  if (mcRes?.rows?.length) {
    for (const row of mcRes.rows) {
      if (!allowedByModalidade.has(row.modalidade_slug)) {
        allowedByModalidade.set(row.modalidade_slug, []);
      }
      allowedByModalidade.get(row.modalidade_slug).push(row.colocacao_slug);
      const multBase = Number(row.multiplicador_base);
      const cot = Number(row.cotacao);
      const fatorEfetivo = usesFullMultiplierForCategory(row.categoria)
        ? 1.0
        : (multBase > 0 ? Number((cot / multBase).toFixed(4)) : Number(row.fator));
      tabela.push({
        modalidade: row.modalidade_slug,
        modalidade_slug: row.modalidade_slug,
        modalidadeNome: row.modalidade_nome,
        categoria: row.categoria,
        colocacao: row.colocacao_slug,
        colocacao_slug: row.colocacao_slug,
        colocacaoNome: row.colocacao_nome,
        multiplicadorBase: multBase,
        fator: fatorEfetivo,
        divisor: Number(row.divisor),
        cotacao: cot,
        limiteAposta: Number(row.limite_aposta),
        premioMaximo: Number(row.premio_maximo)
      });
    }
  }

  const modalidades = modRes.rows.map((m) => {
    const allowed = allowedByModalidade.get(m.slug) || colocacoes.map((c) => c.slug);
    const fullMult = usesFullMultiplierForCategory(m.categoria);
    if (!mcRes?.rows?.length) {
      for (const col of colocacoes) {
        const fatorEfetivo = fullMult ? 1.0 : col.fator;
        tabela.push({
          modalidade: m.slug,
          modalidade_slug: m.slug,
          modalidadeNome: m.nome,
          categoria: m.categoria,
          colocacao: col.slug,
          colocacao_slug: col.slug,
          colocacaoNome: col.nome,
          multiplicadorBase: Number(m.multiplicador),
          fator: fatorEfetivo,
          divisor: col.divisor,
          cotacao: Number((Number(m.multiplicador) * fatorEfetivo).toFixed(2)),
          limiteAposta: Number(m.valor_maximo),
          premioMaximo: Number(m.limite_risco)
        });
      }
    }
    return {
      slug: m.slug,
      codigo: m.codigo || m.slug.toUpperCase(),
      categoria: m.categoria,
      nome: m.nome,
      multiplicador: Number(m.multiplicador),
      digitos_por_palpite: Number(m.digitos_por_palpite),
      qtd_palpites_min: Number(m.qtd_palpites_min),
      qtd_palpites_max: Number(m.qtd_palpites_max),
      numero_min: Number(m.numero_min),
      numero_max: Number(m.numero_max),
      separador: m.separador || '',
      aceita_invertida: Boolean(m.aceita_invertida),
      valor_minimo: Number(m.valor_minimo),
      valor_maximo: Number(m.valor_maximo),
      limite_risco: Number(m.limite_risco),
      colocacoes_permitidas: allowed,
      regras: typeof m.regras === 'object' && m.regras !== null ? m.regras : {},
      ativo: Boolean(m.ativo),
      ordem: Number(m.ordem)
    };
  });

  return { source: 'db', modalidades, colocacoes, tabela };
}

function groupPaymentTable(catalog, categoriaFiltro) {
  const categorias = {
    loterias: [],
    quininha: [],
    seninha: [],
    lotinha: [],
    fazendinha: []
  };

  const rowsByMod = new Map();
  for (const row of catalog.tabela) {
    if (!rowsByMod.has(row.modalidade)) {
      rowsByMod.set(row.modalidade, []);
    }
    rowsByMod.get(row.modalidade).push({
      slug: row.colocacao,
      nome: row.colocacaoNome,
      fator: row.fator,
      divisor: row.divisor,
      cotacao: row.cotacao,
      limiteAposta: row.limiteAposta,
      premioMaximo: row.premioMaximo
    });
  }

  for (const mod of catalog.modalidades) {
    if (categoriaFiltro && mod.categoria !== categoriaFiltro) continue;
    const bucket = categorias[mod.categoria] || (categorias[mod.categoria] = []);
    bucket.push({
      slug: mod.slug,
      codigo: mod.codigo,
      nome: mod.nome,
      categoria: mod.categoria,
      multiplicador: mod.multiplicador,
      digitosPorPalpite: mod.digitos_por_palpite,
      digitos_por_palpite: mod.digitos_por_palpite,
      qtd_palpites_min: mod.qtd_palpites_min,
      qtd_palpites_max: mod.qtd_palpites_max,
      regras: mod.regras,
      colocacoes: rowsByMod.get(mod.slug) || []
    });
  }

  const tabela = categoriaFiltro
    ? catalog.tabela.filter((t) => t.categoria === categoriaFiltro)
    : catalog.tabela;

  return {
    source: catalog.source,
    categorias,
    modalidades: categoriaFiltro
      ? catalog.modalidades.filter((m) => m.categoria === categoriaFiltro)
      : catalog.modalidades,
    colocacoes: catalog.colocacoes,
    tabela,
    combinacoes: tabela
  };
}

function truncateTo2(num) {
  return Math.floor((num + 1e-9) * 100) / 100;
}

function countUniquePermutations(digits, targetLen) {
  const k = targetLen || digits.length;
  const counts = {};
  for (const ch of digits) counts[ch] = (counts[ch] || 0) + 1;
  if (k === digits.length) {
    const fact = (n) => {
      let r = 1;
      for (let i = 2; i <= n; i++) r *= i;
      return r;
    };
    let denom = 1;
    for (const ch of Object.keys(counts)) denom *= fact(counts[ch]);
    return Math.max(1, Math.round(fact(digits.length) / denom));
  }
  const uniqueChars = Object.keys(counts);
  let total = 0;
  function dfs(depth) {
    if (depth === k) {
      total += 1;
      return;
    }
    for (const ch of uniqueChars) {
      if (counts[ch] > 0) {
        counts[ch] -= 1;
        dfs(depth + 1);
        counts[ch] += 1;
      }
    }
  }
  dfs(0);
  return Math.max(1, total);
}

function maxDigitRepeatCount(digits) {
  const counts = {};
  let max = 0;
  for (const ch of digits) {
    counts[ch] = (counts[ch] || 0) + 1;
    if (counts[ch] > max) max = counts[ch];
  }
  return max;
}

function normalizeLookupKey(val) {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const MODALIDADE_ALIASES = {
  milhar_centena: 'milhar_ct',
  milhar_e_ct: 'milhar_ct',
  mbrinde: 'milhar_brinde',
  milhar_brinde: 'milhar_brinde',
  qig: 'quina_gp',
  quina_gp_8_5: 'quina_gp',
  sg: 'sena_gp',
  sena_gp_10_6: 'sena_gp',
  cinve: 'centena_inv_esq',
  c3x: 'centena_3x'
};

function findModalidade(catalog, modalidadeInput, tipoInput) {
  const raw = String(modalidadeInput || '').trim();
  const key = normalizeLookupKey(raw);
  const resolvedKey = MODALIDADE_ALIASES[key] || key;
  const tipoNorm = normalizeLookupKey(tipoInput);

  if (!resolvedKey) return null;

  const matchesMod = (m) =>
    m.slug.toLowerCase() === raw.toLowerCase() ||
    m.slug.toLowerCase() === resolvedKey ||
    normalizeLookupKey(m.codigo) === key ||
    normalizeLookupKey(m.codigo) === resolvedKey ||
    normalizeLookupKey(m.nome) === resolvedKey;

  if (tipoNorm === 'fazendinha') {
    const fazMatch = catalog.modalidades.find(
      (m) =>
        m.categoria === 'fazendinha' &&
        (matchesMod(m) || m.slug === `fazendinha_${resolvedKey}`)
    );
    if (fazMatch) return fazMatch;
  }

  const sameCategoryMatch = tipoNorm
    ? catalog.modalidades.find((m) => m.categoria === tipoNorm && matchesMod(m))
    : null;
  if (sameCategoryMatch) return sameCategoryMatch;

  return catalog.modalidades.find(matchesMod) || null;
}

function findColocacao(catalog, colocacaoInput, mod) {
  if (!colocacaoInput) {
    const preferred = mod.colocacoes_permitidas?.includes('1premio')
      ? '1premio'
      : mod.colocacoes_permitidas?.[0] || '1premio';
    return catalog.colocacoes.find((c) => c.slug === preferred) || catalog.colocacoes[0];
  }
  const raw = String(colocacaoInput).trim();
  const key = normalizeLookupKey(raw);
  const compactKey = key.replace(/_/g, '');
  return (
    catalog.colocacoes.find(
      (c) =>
        c.slug.toLowerCase() === raw.toLowerCase() ||
        normalizeLookupKey(c.nome) === key ||
        normalizeLookupKey(c.slug) === key ||
        normalizeLookupKey(c.slug).replace(/_/g, '') === compactKey
    ) || null
  );
}

function parsePalpites(palpitesInput, mod) {
  let rawList;
  if (Array.isArray(palpitesInput)) {
    rawList = palpitesInput;
  } else if (typeof palpitesInput === 'string' && palpitesInput.trim()) {
    rawList = [palpitesInput.trim()];
  } else {
    return { errors: ['Informe ao menos um palpite válido.'], normalized: [] };
  }

  if (rawList.length === 0) {
    return { errors: ['Informe ao menos um palpite.'], normalized: [] };
  }

  const isMultiPick = mod.qtd_palpites_min > 1;
  const digitLen = mod.digitos_por_palpite;
  const errors = [];
  const normalized = [];

  let items = rawList.map((item) => String(item).trim()).filter(Boolean);
  if (
    isMultiPick &&
    items.length >= mod.qtd_palpites_min &&
    items.every((item) => /^\d+$/.test(item) && item.length <= digitLen)
  ) {
    items = [items.join(mod.separador || ' ')];
  }

  if (items.length === 0) {
    return { errors: ['Nenhum palpite válido informado.'], normalized: [] };
  }

  if (!isMultiPick && mod.qtd_palpites_max > 0 && items.length > mod.qtd_palpites_max) {
    return {
      errors: [`${mod.nome} permite no máximo ${mod.qtd_palpites_max} palpites por aposta.`],
      normalized: []
    };
  }

  for (const item of items) {
    const tokens = isMultiPick
      ? item.split(/[\s,\-/;]+/).filter(Boolean)
      : [item];

    if (tokens.length < mod.qtd_palpites_min || tokens.length > mod.qtd_palpites_max) {
      errors.push(
        `${mod.nome} exige entre ${mod.qtd_palpites_min} e ${mod.qtd_palpites_max} números por palpite (recebido: ${tokens.length}).`
      );
      continue;
    }

    const normalizedTokens = [];
    const seen = new Set();
    let itemInvalid = false;

    for (const token of tokens) {
      if (!/^\d+$/.test(token)) {
        errors.push(`Palpite "${token}" deve conter apenas dígitos.`);
        itemInvalid = true;
        break;
      }
      const maxInvLen = mod.aceita_invertida ? (digitLen === 3 ? 8 : digitLen === 4 ? 10 : digitLen) : digitLen;
      if (token.length < digitLen || token.length > maxInvLen) {
        errors.push(
          mod.aceita_invertida && maxInvLen > digitLen
            ? `Palpite "${token}" deve ter entre ${digitLen} e ${maxInvLen} dígitos para ${mod.nome}.`
            : `Palpite "${token}" deve ter exatamente ${digitLen} dígito(s) para ${mod.nome}.`
        );
        itemInvalid = true;
        break;
      }
      if (mod.aceita_invertida) {
        const repeatLimit = digitLen === 3 ? 4 : 5;
        if (maxDigitRepeatCount(token) >= repeatLimit) {
          errors.push(`Palpite "${token}" excede o limite de dígitos repetidos para ${mod.nome}.`);
          itemInvalid = true;
          break;
        }
      } else {
        const numVal = parseInt(token, 10);
        if (numVal < mod.numero_min || numVal > mod.numero_max) {
          errors.push(
            `Número "${token}" fora do intervalo permitido (${String(mod.numero_min).padStart(digitLen, '0')} a ${String(mod.numero_max).padStart(digitLen, '0')}) para ${mod.nome}.`
          );
          itemInvalid = true;
          break;
        }
      }
      if (isMultiPick) {
        if (seen.has(token)) {
          errors.push(`Número repetido "${token}" no mesmo palpite de ${mod.nome}.`);
          itemInvalid = true;
          break;
        }
        seen.add(token);
      }
      normalizedTokens.push(token);
    }

    if (!itemInvalid) {
      normalized.push(normalizedTokens.join(mod.separador || ' '));
    }
  }

  return { errors, normalized };
}

async function checkBetEngine(payload = {}) {
  const {
    tipo,
    modalidade,
    colocacao,
    palpites,
    valor,
    modo: modoRaw,
    modoValor,
    modo_valor,
    sorteExtra = false,
    sorte_extra = false
  } = payload;
  const modo = modoRaw || modoValor || modo_valor || 'cada';

  const catalog = await loadCatalogData();
  const errors = [];

  if (!modalidade) {
    errors.push('Modalidade é obrigatória.');
    return { valid: false, status: 400, error: errors[0], errors };
  }

  const mod = findModalidade(catalog, modalidade, tipo);
  if (!mod) {
    errors.push(`Modalidade "${modalidade}" não encontrada.`);
    return { valid: false, status: 400, error: errors[0], errors };
  }

  if (tipo && normalizeLookupKey(tipo) !== normalizeLookupKey(mod.categoria)) {
    const tipoNorm = normalizeLookupKey(tipo);
    if (['loterias', 'quininha', 'seninha', 'lotinha', 'fazendinha'].includes(tipoNorm)) {
      errors.push(`Modalidade ${mod.nome} pertence à categoria "${mod.categoria}", não "${tipo}".`);
    }
  }

  const col = findColocacao(catalog, colocacao, mod);
  if (!col) {
    errors.push(`Colocação "${colocacao}" não encontrada.`);
  } else if (
    mod.colocacoes_permitidas?.length &&
    !mod.colocacoes_permitidas.includes(col.slug)
  ) {
    errors.push(`Colocação "${col.nome}" não é permitida para ${mod.nome}.`);
  }

  const modoNorm = String(modo || 'cada').toLowerCase();
  if (!['cada', 'todos'].includes(modoNorm)) {
    errors.push('Modo de valor inválido. Use "cada" ou "todos".');
  }

  const valorNum = Number(valor);
  if (!Number.isFinite(valorNum) || valorNum <= 0) {
    errors.push('Valor da aposta deve ser maior que zero.');
  }

  const parsed = parsePalpites(palpites, mod);
  errors.push(...parsed.errors);

  if (errors.length > 0) {
    return { valid: false, status: 400, error: errors[0], errors };
  }

  const qtdPalpites = parsed.normalized.length;
  const tableRow = catalog.tabela.find(
    (t) => t.modalidade === mod.slug && t.colocacao === col.slug
  );

  const isSorteExtra = Boolean(sorteExtra || sorte_extra) && Array.isArray(mod.regras?.special) && mod.regras.special.length > 0;
  const specialTiers = Array.isArray(mod.regras?.special) ? mod.regras.special : [];
  const fatorColocacao = tableRow
    ? tableRow.fator
    : (usesFullMultiplierForCategory(mod.categoria) ? 1.0 : col.fator);
  const cotacaoBase = isSorteExtra
    ? Number(specialTiers[specialTiers.length - 1].value)
    : (tableRow
        ? tableRow.cotacao
        : Number((mod.multiplicador * fatorColocacao).toFixed(2)));
  const limiteAposta = tableRow ? tableRow.limiteAposta : mod.valor_maximo;
  const premioMaximo = Math.max(tableRow ? tableRow.premioMaximo : mod.limite_risco, mod.limite_risco);

  const combinacoes = mod.aceita_invertida
    ? parsed.normalized.reduce((acc, p) => acc + countUniquePermutations(p, mod.digitos_por_palpite), 0)
    : qtdPalpites;

  const avgCombinacoesPorPalpite = mod.aceita_invertida ? combinacoes / qtdPalpites : 1;
  const cotacaoEfetiva = Number((cotacaoBase / avgCombinacoesPorPalpite).toFixed(2));

  const valorTotal = modoNorm === 'cada'
    ? truncateTo2(valorNum * qtdPalpites)
    : truncateTo2(valorNum);

  const valorPorPalpite = modoNorm === 'cada'
    ? truncateTo2(valorNum)
    : truncateTo2(valorTotal / qtdPalpites);

  if (valorPorPalpite < mod.valor_minimo) {
    errors.push(
      `Valor por palpite (R$ ${valorPorPalpite.toFixed(2)}) é menor que o mínimo permitido (R$ ${mod.valor_minimo.toFixed(2)}).`
    );
  }
  if (valorPorPalpite > limiteAposta) {
    errors.push(
      `Valor por palpite (R$ ${valorPorPalpite.toFixed(2)}) excede o limite máximo (R$ ${limiteAposta.toFixed(2)}).`
    );
  }

  const premioEstimado = Number((valorPorPalpite * cotacaoEfetiva).toFixed(2));
  if (premioEstimado > premioMaximo) {
    errors.push(
      `Prêmio estimado (R$ ${premioEstimado.toFixed(2)}) excede o limite de risco (R$ ${premioMaximo.toFixed(2)}).`
    );
  }

  if (errors.length > 0) {
    return { valid: false, status: 400, error: errors[0], errors };
  }

  return {
    valid: true,
    status: 200,
    source: catalog.source,
    tipo: mod.categoria,
    modalidade: mod.slug,
    modalidadeNome: mod.nome,
    colocacao: col.slug,
    colocacaoNome: col.nome,
    modo: modoNorm,
    sorteExtra: isSorteExtra,
    faixasPremiacao: specialTiers,
    palpitesNormalizados: parsed.normalized,
    qtdPalpites,
    combinacoes,
    valorInformado: Number(valorNum.toFixed(2)),
    valorPorPalpite,
    valorTotal,
    multiplicador: isSorteExtra ? cotacaoBase : mod.multiplicador,
    fatorColocacao,
    cotacao: cotacaoBase,
    cotacaoEfetiva,
    premioEstimado,
    premioMaximo,
    arredondamento: ROUNDING_RULE,
    regrasArredondamento: ROUNDING_RULE
  };
}

function parseDateParam(dataParam) {
  if (!dataParam) return new Date();
  const str = String(dataParam).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str);
  if (brMatch) {
    return new Date(Number(brMatch[3]), Number(brMatch[2]) - 1, Number(brMatch[1]));
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatHHMM(val) {
  if (!val) return '';
  return String(val).slice(0, 5);
}

// GET /api/jogos/payment-table
router.get('/payment-table', async (req, res) => {
  try {
    const catalog = await loadCatalogData();
    const payload = groupPaymentTable(catalog, req.query.categoria);
    res.json(payload);
  } catch (err) {
    console.error('Erro em GET /api/jogos/payment-table:', err);
    res.status(500).json({ error: 'Erro ao carregar tabela de pagamentos.' });
  }
});

// GET /api/jogos/rules
router.get('/rules', async (req, res) => {
  try {
    const catalog = await loadCatalogData();
    const categoria = req.query.categoria;
    const filtered = categoria
      ? catalog.modalidades.filter((m) => m.categoria === categoria)
      : catalog.modalidades;

    const rules = {};
    const list = [];
    for (const m of filtered) {
      const ruleObj = {
        slug: m.slug,
        nome: m.nome,
        categoria: m.categoria,
        digitosPorPalpite: m.digitos_por_palpite,
        qtdPalpitesMin: m.qtd_palpites_min,
        qtdPalpitesMax: m.qtd_palpites_max,
        numeroMin: m.numero_min,
        numeroMax: m.numero_max,
        separador: m.separador,
        aceitaInvertida: m.aceita_invertida,
        valorMinimo: m.valor_minimo,
        valorMaximo: m.valor_maximo,
        colocacoesPermitidas: m.colocacoes_permitidas,
        regras: m.regras
      };
      rules[m.slug] = ruleObj;
      list.push(ruleObj);
    }

    res.json({ source: catalog.source, rules, list });
  } catch (err) {
    console.error('Erro em GET /api/jogos/rules:', err);
    res.status(500).json({ error: 'Erro ao carregar regras das modalidades.' });
  }
});

// GET /api/jogos/limits
router.get('/limits', async (req, res) => {
  try {
    const catalog = await loadCatalogData();
    const { modalidade, colocacao } = req.query;
    const modBySlug = new Map(catalog.modalidades.map((m) => [m.slug, m]));

    const items = [];
    const byModalidade = {};

    for (const row of catalog.tabela) {
      if (modalidade && row.modalidade !== modalidade) continue;
      if (colocacao && row.colocacao !== colocacao) continue;

      const mod = modBySlug.get(row.modalidade);
      const entry = {
        modalidade: row.modalidade,
        modalidadeNome: row.modalidadeNome,
        categoria: row.categoria,
        colocacao: row.colocacao,
        colocacaoNome: row.colocacaoNome,
        valorMinimo: mod ? mod.valor_minimo : 0.1,
        valorMaximo: row.limiteAposta,
        limiteAposta: row.limiteAposta,
        premioMaximo: row.premioMaximo,
        limiteRisco: mod ? mod.limite_risco : row.premioMaximo
      };
      items.push(entry);

      if (!byModalidade[row.modalidade]) {
        byModalidade[row.modalidade] = {
          valorMinimo: entry.valorMinimo,
          valorMaximo: entry.valorMaximo,
          limiteAposta: entry.limiteAposta,
          premioMaximo: entry.premioMaximo,
          limiteRisco: entry.limiteRisco,
          colocacoes: {}
        };
      }
      byModalidade[row.modalidade].colocacoes[row.colocacao] = {
        limiteAposta: entry.limiteAposta,
        premioMaximo: entry.premioMaximo
      };
    }

    res.json({
      source: catalog.source,
      valorMinimo: 0.1,
      valorMaximo: 5000.0,
      limiteAposta: 1000.0,
      premioMaximo: 500000.0,
      porModalidade: byModalidade,
      byModalidade,
      porColocacao: {},
      items,
      limits: {
        valorMinimo: 0.1,
        valorMaximo: 5000.0,
        limiteAposta: 1000.0,
        premioMaximo: 500000.0,
        porModalidade: byModalidade,
        porColocacao: {},
        items
      }
    });
  } catch (err) {
    console.error('Erro em GET /api/jogos/limits:', err);
    res.status(500).json({ error: 'Erro ao carregar limites de apostas.' });
  }
});

const WEEKDAY_NAMES_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function getUpcomingFederalDates(fromDate = new Date(), count = 6) {
  const dates = [];
  const cursor = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  for (let i = 0; i < 30 && dates.length < count; i++) {
    if (FEDERAL_DAYS.includes(cursor.getDay())) {
      const raw = formatDateISO(cursor);
      const dd = String(cursor.getDate()).padStart(2, '0');
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      dates.push({
        raw,
        day: `${dd}/${mm}`,
        weekName: WEEKDAY_NAMES_PT[cursor.getDay()]
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function isFederalHorario(h) {
  const code = String(h.codigo || '').toLowerCase();
  const nome = String(h.nome || '').toUpperCase();
  return code.includes('federal') || nome.includes('FEDERAL');
}

// GET /api/jogos/loterias?data=YYYY-MM-DD&category=FEDERAL
router.get('/loterias', async (req, res) => {
  try {
    const category = req.query.category ? String(req.query.category).trim().toUpperCase() : null;
    const isFederal = category === 'FEDERAL';

    let targetDate = parseDateParam(req.query.data);
    if (isFederal && !req.query.data && !FEDERAL_DAYS.includes(targetDate.getDay())) {
      const nextFed = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
      while (!FEDERAL_DAYS.includes(nextFed.getDay())) {
        nextFed.setDate(nextFed.getDate() + 1);
      }
      targetDate = nextFed;
    }

    const targetISO = formatDateISO(targetDate);
    const todayISO = formatDateISO(new Date());
    const isToday = targetISO === todayISO;
    const weekday = targetDate.getDay(); // 0=Dom..6=Sab
    const incluirEncerrados = req.query.incluirEncerrados === 'true';

    const now = new Date();
    const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const lotRes = await safeQuery(
      `SELECT id, slug, nome, uf, tipo, ativo, ordem
       FROM loterias
       WHERE ativo = TRUE
       ORDER BY ordem ASC, nome ASC`
    );
    const horRes = await safeQuery(
      `SELECT h.codigo, h.nome, h.hora_sorteio, h.hora_fechamento, h.dias_semana, h.ativo,
              l.slug AS loteria_slug, l.nome AS loteria_nome
       FROM horarios_extracao h
       JOIN loterias l ON l.id = h.loteria_id
       WHERE h.ativo = TRUE AND l.ativo = TRUE
       ORDER BY h.hora_sorteio ASC, h.nome ASC`
    );

    const source = lotRes?.rows?.length && horRes?.rows?.length ? 'db' : 'fallback';
    const rawLoterias = source === 'db' ? lotRes.rows : LOTERIAS_CATALOG;
    const rawHorarios = source === 'db' ? horRes.rows : HORARIOS_CATALOG;

    const horariosFiltrados = rawHorarios
      .filter((h) => {
        if (isFederal && !isFederalHorario(h)) return false;
        const dias = Array.isArray(h.dias_semana) ? h.dias_semana.map(Number) : ALL_DAYS;
        if (!dias.includes(weekday)) return false;
        const fech = formatHHMM(h.hora_fechamento);
        if (isToday && !incluirEncerrados && fech <= nowHHMM) return false;
        return true;
      })
      .map((h) => {
        const horaSorteio = formatHHMM(h.hora_sorteio);
        const horaFechamento = formatHHMM(h.hora_fechamento);
        return {
          codigo: h.codigo,
          nome: h.nome,
          loteriaSlug: h.loteria_slug,
          loteria_slug: h.loteria_slug,
          loteriaId: h.loteria_slug,
          isFederal: isFederalHorario(h),
          horaSorteio,
          horaFechamento,
          hora_sorteio: horaSorteio,
          hora_fechamento: horaFechamento,
          hora: horaSorteio,
          fechamento: horaFechamento,
          diasSemana: Array.isArray(h.dias_semana) ? h.dias_semana.map(Number) : ALL_DAYS,
          aberto: !isToday || horaFechamento > nowHHMM
        };
      });

    const horariosByLoteria = new Map();
    for (const h of horariosFiltrados) {
      if (!horariosByLoteria.has(h.loteriaSlug)) {
        horariosByLoteria.set(h.loteriaSlug, []);
      }
      horariosByLoteria.get(h.loteriaSlug).push(h);
    }

    const federalSlugs = new Set(
      rawHorarios.filter(isFederalHorario).map((h) => h.loteria_slug)
    );
    const filteredRawLoterias = isFederal
      ? rawLoterias.filter((l) => federalSlugs.has(l.slug))
      : rawLoterias;

    const loterias = filteredRawLoterias.map((l) => ({
      slug: l.slug,
      nome: l.nome,
      uf: l.uf,
      tipo: l.tipo || 'tradicional',
      horarios: horariosByLoteria.get(l.slug) || []
    }));

    const payload = {
      source,
      data: targetISO,
      diaSemana: weekday,
      loterias,
      horarios: horariosFiltrados
    };

    if (isFederal) {
      payload.category = 'FEDERAL';
      payload.diasPermitidos = FEDERAL_DAYS;
      payload.datasDisponiveis = getUpcomingFederalDates();
    }

    res.json(payload);
  } catch (err) {
    console.error('Erro em GET /api/jogos/loterias:', err);
    res.status(500).json({ error: 'Erro ao carregar loterias e horários.' });
  }
});

// POST /api/jogos/simulator — espelha MegaBixo POST /simulator
router.post('/simulator', async (req, res) => {
  try {
    const body = req.body || {};
    const amountRaw = body.amount ?? body.valor;
    const nameRaw = body.name ?? body.modalidade;
    const colocationRaw = body.colocation ?? body.colocacao;
    const isSorteExtraReq = Boolean(body.sorteExtra ?? body.sorte_extra);

    const amountNum = Number(amountRaw);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      return res.status(400).json({ error: 'Informe um valor (amount) maior que zero.' });
    }
    if (!nameRaw) {
      return res.status(400).json({ error: 'Nome ou código da modalidade (name) é obrigatório.' });
    }

    const catalog = await loadCatalogData();
    const mod = findModalidade(catalog, nameRaw);
    if (!mod) {
      return res.status(400).json({ error: `Modalidade "${nameRaw}" não encontrada.` });
    }

    const col = findColocacao(catalog, colocationRaw, mod);
    if (!col) {
      return res.status(400).json({ error: `Colocação "${colocationRaw}" não encontrada.` });
    }
    if (mod.colocacoes_permitidas?.length && !mod.colocacoes_permitidas.includes(col.slug)) {
      return res.status(400).json({ error: `Colocação "${col.nome}" não é permitida para ${mod.nome}.` });
    }

    const tableRow = catalog.tabela.find(
      (t) => t.modalidade === mod.slug && t.colocacao === col.slug
    );
    const specialTiers = Array.isArray(mod.regras?.special) ? mod.regras.special : [];
    const useSorteExtra = isSorteExtraReq && specialTiers.length > 0;
    const cotationBase = useSorteExtra
      ? Number(specialTiers[specialTiers.length - 1].value)
      : (tableRow
          ? tableRow.cotacao
          : Number((mod.multiplicador * (usesFullMultiplierForCategory(mod.categoria) ? 1.0 : col.fator)).toFixed(2)));

    let combinacoes = 1;
    if (mod.aceita_invertida && body.palpites) {
      const parsed = parsePalpites(body.palpites, mod);
      if (parsed.errors.length === 0 && parsed.normalized.length > 0) {
        combinacoes = parsed.normalized.reduce((acc, p) => acc + countUniquePermutations(p, mod.digitos_por_palpite), 0) / parsed.normalized.length;
      }
    }

    const cotation = Number((cotationBase / combinacoes).toFixed(2));
    const award = Number((amountNum * cotation).toFixed(2));

    return res.json({
      cotation,
      award,
      amount: Number(amountNum.toFixed(2)),
      modalidade: mod.slug,
      modalidadeNome: mod.nome,
      colocacao: col.slug,
      colocacaoNome: col.nome,
      sorteExtra: useSorteExtra
    });
  } catch (err) {
    console.error('Erro em POST /api/jogos/simulator:', err);
    return res.status(500).json({ error: 'Erro ao simular cotação.' });
  }
});

function resolveLotteryForAtrasados(loteriasList, input) {
  if (!input && input !== 0) return loteriasList[0];
  const asNum = Number(input);
  if (Number.isInteger(asNum) && asNum >= 1 && asNum <= loteriasList.length) {
    return loteriasList[asNum - 1];
  }
  const key = normalizeLookupKey(input);
  return loteriasList.find(
    (l) => l.slug.toLowerCase() === String(input).trim().toLowerCase() || normalizeLookupKey(l.nome) === key || normalizeLookupKey(l.slug) === key
  ) || null;
}

function parseColocacaoAtrasados(input) {
  if (input === undefined || input === null || input === '') return 1;
  const match = /^(\d+)/.exec(String(input).trim());
  const num = match ? Number(match[1]) : Number(input);
  if (!Number.isInteger(num) || num < 1 || num > 5) return null;
  return num;
}

async function computeOverdueAnimals(loteriaSlug, lotIndex, colocacaoNum) {
  const seedBase = (lotIndex + 1) * 17 + colocacaoNum * 31;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const prizeIdx = Math.max(0, colocacaoNum - 1);

  const mem = dataStore.getMemoryStore();
  const pgRes = await safeQuery(
    `SELECT data, premios, numeros, fonte
     FROM public.resultados
     WHERE LOWER(loteria) = $1
     ORDER BY data DESC, hora DESC
     LIMIT 120`,
    [String(loteriaSlug || '').toLowerCase()]
  );

  const memMatches = (mem.resultados || []).filter(
    (r) => String(r.loteria || '').toLowerCase() === String(loteriaSlug || '').toLowerCase()
  );
  const allRows = [...memMatches, ...(pgRes?.rows || [])];

  const realAppearanceByGrupo = new Map();
  let realDrawsCount = 0;

  for (const r of allRows) {
    const premios = Array.isArray(r.premios) ? r.premios : [];
    const targetPrize = premios[prizeIdx];
    const milhar = targetPrize?.milhar || (Array.isArray(r.numeros) ? r.numeros[prizeIdx] : null);
    if (!milhar) continue;

    if (realtimeSyncService.isRealSource(r.fonte)) {
      realDrawsCount++;
    }
    const dez = parseInt(String(milhar).slice(-2), 10);
    if (Number.isNaN(dez)) continue;
    const grupo = dez === 0 ? 25 : Math.ceil(dez / 4);
    let drawISO = '';
    if (r.data instanceof Date && !Number.isNaN(r.data.getTime())) {
      drawISO = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(r.data);
    } else if (r.data) {
      const rawDate = String(r.data).trim();
      const isoMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);
      if (isoMatch) {
        drawISO = isoMatch[1];
      } else {
        const parsedDate = new Date(rawDate);
        if (!Number.isNaN(parsedDate.getTime())) {
          drawISO = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(parsedDate);
        }
      }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(drawISO)) continue;

    const existing = realAppearanceByGrupo.get(grupo);
    if (!existing || drawISO > existing.lastISO) {
      realAppearanceByGrupo.set(grupo, {
        lastISO: drawISO,
        isReal: realtimeSyncService.isRealSource(r.fonte),
        count: (existing?.count || 0) + 1
      });
    } else {
      existing.count += 1;
    }
  }

  const animals = BICHOS_CATALOG.map((bicho, idx) => {
    const hit = realAppearanceByGrupo.get(bicho.grupo);
    if (hit) {
      const [y, m, d] = hit.lastISO.split('-').map(Number);
      const hitMs = new Date(y, m - 1, d).getTime();
      const days = Math.max(0, Math.round((todayMidnight - hitMs) / 86400000));
      return {
        grupo: bicho.grupo,
        grupoStr: String(bicho.grupo).padStart(2, '0'),
        animal: bicho.nome,
        bicho: bicho.nome,
        nome: bicho.nome,
        dezenas: bicho.dezenas,
        img: bicho.img,
        days,
        diasAtraso: days,
        last: hit.lastISO,
        ultimaAparicao: new Date(y, m - 1, d).toLocaleDateString('pt-BR'),
        extracoesSemSair: days * (loteriaSlug === 'rio_federal' ? 4 : 2),
        fromRealData: hit.isReal
      };
    }

    const hash = ((bicho.grupo * 29 + seedBase) * (colocacaoNum + 3) + idx * 7) % 47;
    const days = Math.max(1, hash);
    const extracoesSemSair = days * (loteriaSlug === 'rio_federal' ? 4 : 2);
    const lastDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
    const lastISO = formatDateISO(lastDate);

    return {
      grupo: bicho.grupo,
      grupoStr: String(bicho.grupo).padStart(2, '0'),
      animal: bicho.nome,
      bicho: bicho.nome,
      nome: bicho.nome,
      dezenas: bicho.dezenas,
      img: bicho.img,
      days,
      diasAtraso: days,
      last: lastISO,
      ultimaAparicao: lastDate.toLocaleDateString('pt-BR'),
      extracoesSemSair,
      fromRealData: false
    };
  }).sort((a, b) => b.days - a.days || a.grupo - b.grupo);

  const source = realDrawsCount > 0
    ? (realAppearanceByGrupo.size >= 15 ? 'real_results' : 'hybrid')
    : 'fallback';
  return { animals, source, realDrawsCount };
}

// GET /api/jogos/cef/:game — próximos concursos oficiais da Caixa (Quininha, Seninha, Lotinha, Federal)
router.get('/cef/:game', async (req, res) => {
  try {
    const game = String(req.params.game || '').toLowerCase();
    if (!['quininha', 'seninha', 'lotinha', 'federal', 'quina', 'megasena', 'lotofacil'].includes(game)) {
      return res.status(400).json({ error: 'Modalidade CEF inválida.' });
    }
    const isTestDisabled = process.env.NODE_ENV === 'test' && process.env.ZBIXO_LIVE_FEEDS !== 'true';
    if (isTestDisabled) {
      const todayIso = formatDateISO(new Date());
      return res.json({
        game,
        modalidadeCaixa: caixaApiService.GAME_TO_CAIXA_MOD[game] || game,
        source: 'fallback',
        ultimoResultado: null,
        draws: [{ id: `${game}_${todayIso}`, concurso: null, nome: `${game.toUpperCase()} (${todayIso.split('-').reverse().join('/')})`, data: todayIso, hora: '20:00', fonte: 'fallback' }]
      });
    }
    const forceRefresh = req.query.refresh === '1';
    const data = await caixaApiService.getUpcomingCefDraws(game, { forceRefresh });
    return res.json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Erro ao consultar concursos CEF.' });
  }
});

async function loadLoteriasForAux() {
  const lotRes = await safeQuery(
    `SELECT slug, nome, uf, tipo, ordem
     FROM loterias
     WHERE ativo = TRUE
     ORDER BY ordem ASC, nome ASC`
  );
  const raw = lotRes?.rows?.length ? lotRes.rows : LOTERIAS_CATALOG;
  return raw.map((l, idx) => ({
    id: idx + 1,
    slug: l.slug,
    nome: l.nome,
    title: l.nome,
    uf: l.uf,
    tipo: l.tipo || 'tradicional'
  }));
}

// GET /api/jogos/atrasados — espelha /lates/list (+ animais opcionais)
router.get('/atrasados', async (req, res) => {
  try {
    const loterias = await loadLoteriasForAux();
    const lotInput = req.query.loteria ?? req.query.idLottery;
    const colNum = parseColocacaoAtrasados(req.query.colocacao ?? req.query.colocation);
    if (!colNum) {
      return res.status(400).json({ error: 'Colocação inválida. Informe entre 1 e 5.' });
    }

    const selectedLot = resolveLotteryForAtrasados(loterias, lotInput);
    if (!selectedLot) {
      return res.status(404).json({ error: 'Loteria não encontrada.' });
    }

    const lotIndex = loterias.findIndex((l) => l.slug === selectedLot.slug);
    const { animals, source, realDrawsCount } = await computeOverdueAnimals(selectedLot.slug, lotIndex, colNum);

    return res.json({
      source,
      realDrawsCount,
      loterias,
      colocacoes: [1, 2, 3, 4, 5],
      loteria: selectedLot,
      colocacao: colNum,
      animals,
      atrasados: animals
    });
  } catch (err) {
    console.error('Erro em GET /api/jogos/atrasados:', err);
    return res.status(500).json({ error: 'Erro ao consultar animais atrasados.' });
  }
});

// POST /api/jogos/atrasados — espelha /lates/animals
router.post('/atrasados', async (req, res) => {
  try {
    const body = req.body || {};
    const loterias = await loadLoteriasForAux();
    const lotInput = body.idLottery ?? body.loteria ?? body.lottery;
    const colNum = parseColocacaoAtrasados(body.colocation ?? body.colocacao);

    if (!colNum) {
      return res.status(400).json({ error: 'Colocação inválida. Informe entre 1 e 5.' });
    }

    const selectedLot = resolveLotteryForAtrasados(loterias, lotInput);
    if (!selectedLot) {
      return res.status(404).json({ error: 'Loteria não encontrada.' });
    }

    const lotIndex = loterias.findIndex((l) => l.slug === selectedLot.slug);
    const { animals, source, realDrawsCount } = await computeOverdueAnimals(selectedLot.slug, lotIndex, colNum);

    return res.json({
      source,
      realDrawsCount,
      loteria: selectedLot,
      colocation: colNum,
      colocacao: colNum,
      animals,
      atrasados: animals
    });
  } catch (err) {
    console.error('Erro em POST /api/jogos/atrasados:', err);
    return res.status(500).json({ error: 'Erro ao consultar animais atrasados.' });
  }
});

function buildHoroscopoPayload(signDef, dateObj = new Date()) {
  const bicho = BICHOS_CATALOG.find((b) => b.grupo === signDef.grupo) || BICHOS_CATALOG[0];
  const daySeed = dateObj.getFullYear() * 10000 + (dateObj.getMonth() + 1) * 100 + dateObj.getDate();
  const dezIndex = (daySeed + signDef.grupo) % bicho.dezenas.length;
  const dezena = bicho.dezenas[dezIndex];
  const centenaPrefix = String((daySeed + signDef.grupo * 3) % 10);
  const milharPrefix = String((daySeed + signDef.grupo * 7) % 10);
  const centena = `${centenaPrefix}${dezena}`;
  const milhar = `${milharPrefix}${centena}`;

  return {
    sign: signDef.sign,
    nome: signDef.nome,
    emoji: signDef.emoji,
    description: signDef.description,
    grupo: String(bicho.grupo).padStart(2, '0'),
    dezena,
    centena,
    milhar,
    bicho: bicho.nome,
    dezenas: bicho.dezenas
  };
}

// GET /api/jogos/horoscopo
router.get('/horoscopo', (_req, res) => {
  const today = new Date();
  const signs = HOROSCOPO_SIGNS.map((s) => buildHoroscopoPayload(s, today));
  res.json({ data: formatDateISO(today), signs });
});

// GET /api/jogos/horoscopo/:sign — espelha /horoscope/:sign
router.get('/horoscopo/:sign', (req, res) => {
  const key = normalizeLookupKey(req.params.sign);
  const found = HOROSCOPO_SIGNS.find(
    (s) => s.sign === key || s.aliases.includes(key) || normalizeLookupKey(s.nome) === key
  );
  if (!found) {
    return res.status(404).json({ error: `Signo "${req.params.sign}" não encontrado.` });
  }
  return res.json(buildHoroscopoPayload(found, new Date()));
});

// GET /api/jogos/fazendinha — espelha /farms/:date
router.get('/fazendinha', async (req, res) => {
  try {
    const rawDate = req.query.data || req.query.date;
    if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(rawDate).trim()) && !/^\d{2}\/\d{2}\/\d{4}$/.test(String(rawDate).trim())) {
      return res.status(400).json({ error: 'Formato de data inválido. Use YYYY-MM-DD.' });
    }
    const targetDate = parseDateParam(rawDate);
    const targetISO = formatDateISO(targetDate);

    const catalog = await loadCatalogData();
    const fazMods = catalog.modalidades.filter((m) => m.categoria === 'fazendinha');

    const tiersBySlug = {
      fazendinha_grupo: [
        { valor: 1, premio: 21 },
        { valor: 2, premio: 42 },
        { valor: 5, premio: 105 },
        { valor: 10, premio: 210 }
      ],
      fazendinha_dezena: [
        { valor: 1, premio: 82 },
        { valor: 2, premio: 164 },
        { valor: 5, premio: 410 },
        { valor: 10, premio: 820 }
      ],
      fazendinha_centena: [
        { valor: 1, premio: 820 },
        { valor: 2, premio: 1640 }
      ]
    };

    const usedByMod = new Map();
    const usedRes = await safeQuery(
      `SELECT modalidade, palpites
       FROM apostas
       WHERE tipo = 'fazendinha' AND status <> 'cancelada' AND COALESCE(data_sorteio, data_aposta::date) = $1::date`,
      [targetISO]
    );
    if (usedRes?.rows?.length) {
      for (const row of usedRes.rows) {
        if (!usedByMod.has(row.modalidade)) usedByMod.set(row.modalidade, new Set());
        const picks = Array.isArray(row.palpites) ? row.palpites : [];
        for (const p of picks) usedByMod.get(row.modalidade).add(String(p));
      }
    }

    const totalMap = { fazendinha_grupo: 25, fazendinha_dezena: 100, fazendinha_centena: 1000 };
    const typeMap = { fazendinha_grupo: 'GRUPO', fazendinha_dezena: 'DEZENA', fazendinha_centena: 'CENTENA' };
    const defaultAward = { fazendinha_grupo: 21, fazendinha_dezena: 82, fazendinha_centena: 820 };

    let pools = fazMods.map((m, idx) => {
      const useds = Array.from(usedByMod.get(m.slug) || []);
      const totalSlots = totalMap[m.slug] || 100;
      const award = m.multiplicador || defaultAward[m.slug] || 21;
      return {
        idFarm: idx + 1,
        slug: m.slug,
        type: typeMap[m.slug] || m.nome.replace('FAZENDINHA ', ''),
        title: m.nome,
        lock: false,
        price: 1,
        award,
        multiplicador: award,
        tiers: tiersBySlug[m.slug] || [{ valor: 1, premio: award }],
        percent: Number(((useds.length / totalSlots) * 100).toFixed(2)),
        useds
      };
    });

    if (req.query.idFarm) {
      const idFarmNum = Number(req.query.idFarm);
      pools = pools.filter((p) => p.idFarm === idFarmNum);
      if (pools.length === 0) {
        return res.status(404).json({ error: 'Fazendinha não encontrada.' });
      }
    }

    return res.json({
      source: catalog.source,
      data: targetISO,
      pools,
      modalidades: pools
    });
  } catch (err) {
    console.error('Erro em GET /api/jogos/fazendinha:', err);
    return res.status(500).json({ error: 'Erro ao carregar pools da Fazendinha.' });
  }
});

module.exports = router;
module.exports.checkBetEngine = checkBetEngine;
module.exports.loadCatalogData = loadCatalogData;
module.exports.MODALIDADES_CATALOG = MODALIDADES_CATALOG;
module.exports.COLOCACOES_CATALOG = COLOCACOES_CATALOG;
module.exports.LOTERIAS_CATALOG = LOTERIAS_CATALOG;
module.exports.HORARIOS_CATALOG = HORARIOS_CATALOG;
module.exports.BICHOS_CATALOG = BICHOS_CATALOG;
module.exports.HOROSCOPO_SIGNS = HOROSCOPO_SIGNS;
