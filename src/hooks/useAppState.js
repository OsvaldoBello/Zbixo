// src/hooks/useAppState.js
import { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import {
  MODALIDADES_LOTERIAS,
  MODALIDADES_QUININHA,
  MODALIDADES_SENINHA,
  MODALIDADES_LOTINHA,
  MODALIDADES_FAZENDINHA,
  COLOCACOES_LOTERIAS,
  LOTERIAS,
  HORARIOS_EXTRACAO,
  REGRAS_MODALIDADES,
  LIMITES_PADRAO,
} from '../data/gameData';

function useLocalStorage(key, defaultValue) {
  const [state, setState] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : defaultValue;
    } catch { return defaultValue; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* ignore errors */ }
  }, [key, state]);
  return [state, setState];
}

const DEFAULT_TABLES = {
  paymentTable: {
    loterias: MODALIDADES_LOTERIAS,
    quininha: MODALIDADES_QUININHA,
    seninha: MODALIDADES_SENINHA,
    lotinha: MODALIDADES_LOTINHA,
    fazendinha: MODALIDADES_FAZENDINHA,
    colocacoes: COLOCACOES_LOTERIAS,
    cotacoesPorCombinacao: {},
  },
  rules: REGRAS_MODALIDADES,
  limits: {
    ...LIMITES_PADRAO,
    porModalidade: {},
    porColocacao: {},
  },
  loterias: {
    loterias: LOTERIAS,
    horarios: HORARIOS_EXTRACAO,
  },
};

function readCachedTables() {
  try {
    const raw = localStorage.getItem('zbixo_game_tables');
    if (!raw) return DEFAULT_TABLES;
    const parsed = JSON.parse(raw);
    return {
      paymentTable: { ...DEFAULT_TABLES.paymentTable, ...(parsed.paymentTable || {}) },
      rules: { ...DEFAULT_TABLES.rules, ...(parsed.rules || {}) },
      limits: { ...DEFAULT_TABLES.limits, ...(parsed.limits || {}) },
      loterias: { ...DEFAULT_TABLES.loterias, ...(parsed.loterias || {}) },
    };
  } catch {
    return DEFAULT_TABLES;
  }
}

function normalizeModalidadeItem(item, fallbackList = []) {
  const slug = item.slug || item.id || item.code?.toLowerCase();
  const fb = fallbackList.find(m => m.id === slug || m.code === item.code || m.nome === item.nome) || {};
  return {
    ...fb,
    ...item,
    id: slug || fb.id,
    nome: item.nome || item.modalidade || fb.nome,
    multiplicador: Number(item.multiplicador ?? item.cotacao ?? item.normal ?? fb.multiplicador ?? 1),
    digitos: Number(item.digitos ?? item.digitos_por_palpite ?? fb.digitos ?? 2),
    minDig: Number(item.minDig ?? item.qtd_palpites_min ?? item.qtd ?? fb.minDig ?? 1),
    qtdMin: Number(item.qtdMin ?? item.qtd_palpites_min ?? fb.qtdMin ?? 1),
    qtdMax: Number(item.qtdMax ?? item.qtd_palpites_max ?? fb.qtdMax ?? 1),
  };
}

function normalizePaymentTable(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_TABLES.paymentTable;
  const payload = raw.data || raw.paymentTable || raw;
  const cotacoesPorCombinacao = { ...(payload.cotacoesPorCombinacao || {}) };

  if (Array.isArray(payload.combinacoes || payload.modalidade_colocacoes || payload.table)) {
    const list = payload.combinacoes || payload.modalidade_colocacoes || payload.table;
    list.forEach(row => {
      const modKey = row.modalidade_slug || row.modalidade || row.modalidadeId;
      const colKey = row.colocacao_slug || row.colocacao || row.colocacaoId;
      if (modKey && colKey) {
        cotacoesPorCombinacao[`${modKey}:${colKey}`] = {
          cotacao: Number(row.cotacao ?? row.multiplicador ?? 0),
          limiteAposta: row.limite_aposta != null ? Number(row.limite_aposta) : undefined,
          premioMaximo: row.premio_maximo != null ? Number(row.premio_maximo) : undefined,
        };
      }
    });
  }

  const pickCat = (key, fallbackList) => {
    const arr = payload[key] || payload.categorias?.[key];
    if (!Array.isArray(arr) || arr.length === 0) return fallbackList;
    return arr.map(item => normalizeModalidadeItem(item, fallbackList));
  };

  const colocacoesRaw = payload.colocacoes;
  const colocacoes = Array.isArray(colocacoesRaw) && colocacoesRaw.length > 0
    ? colocacoesRaw.map(c => {
        const slug = c.slug || c.id;
        const fb = COLOCACOES_LOTERIAS.find(x => x.id === slug || x.nome === c.nome) || {};
        return {
          ...fb,
          ...c,
          id: slug || fb.id,
          nome: c.nome || fb.nome,
          fator: Number(c.fator ?? fb.fator ?? 1),
          divisor: Number(c.divisor ?? fb.divisor ?? 1),
        };
      })
    : DEFAULT_TABLES.paymentTable.colocacoes;

  return {
    loterias: pickCat('loterias', MODALIDADES_LOTERIAS),
    quininha: pickCat('quininha', MODALIDADES_QUININHA),
    seninha: pickCat('seninha', MODALIDADES_SENINHA),
    lotinha: pickCat('lotinha', MODALIDADES_LOTINHA),
    fazendinha: pickCat('fazendinha', MODALIDADES_FAZENDINHA),
    colocacoes,
    cotacoesPorCombinacao,
  };
}

function normalizeRules(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_TABLES.rules;
  const payload = raw.rules || raw.modalidades || raw.data || raw;
  const map = { ...DEFAULT_TABLES.rules };

  const ingest = (r, keyHint) => {
    const id = r.slug || r.id || keyHint;
    if (!id) return;
    map[id] = {
      ...(map[id] || {}),
      ...r,
      id,
      digitosPorPalpite: Number(r.digitosPorPalpite ?? r.digitos_por_palpite ?? map[id]?.digitosPorPalpite ?? 2),
      qtdPalpitesMin: Number(r.qtdPalpitesMin ?? r.qtd_palpites_min ?? map[id]?.qtdPalpitesMin ?? 1),
      qtdPalpitesMax: Number(r.qtdPalpitesMax ?? r.qtd_palpites_max ?? map[id]?.qtdPalpitesMax ?? 1),
      numeroMin: Number(r.numeroMin ?? r.numero_min ?? map[id]?.numeroMin ?? 0),
      numeroMax: Number(r.numeroMax ?? r.numero_max ?? map[id]?.numeroMax ?? 9999),
      separador: r.separador ?? map[id]?.separador ?? '',
      aceitaInvertida: Boolean(r.aceitaInvertida ?? r.aceita_invertida ?? map[id]?.aceitaInvertida),
      valorMinimo: Number(r.valorMinimo ?? r.valor_minimo ?? map[id]?.valorMinimo ?? LIMITES_PADRAO.valorMinimo),
      valorMaximo: Number(r.valorMaximo ?? r.valor_maximo ?? map[id]?.valorMaximo ?? LIMITES_PADRAO.valorMaximo),
      colocacoesPermitidas: r.colocacoesPermitidas ?? r.colocacoes_permitidas ?? map[id]?.colocacoesPermitidas ?? null,
    };
  };

  if (Array.isArray(payload)) {
    payload.forEach(item => ingest(item));
  } else if (typeof payload === 'object') {
    Object.entries(payload).forEach(([k, v]) => {
      if (v && typeof v === 'object') ingest(v, k);
    });
  }
  return map;
}

function normalizeLimits(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_TABLES.limits;
  const payload = raw.limits || raw.data || raw;
  return {
    valorMinimo: Number(payload.valorMinimo ?? payload.valor_minimo ?? LIMITES_PADRAO.valorMinimo),
    valorMaximo: Number(payload.valorMaximo ?? payload.valor_maximo ?? LIMITES_PADRAO.valorMaximo),
    limiteAposta: Number(payload.limiteAposta ?? payload.limite_aposta ?? LIMITES_PADRAO.limiteAposta),
    premioMaximo: Number(payload.premioMaximo ?? payload.premio_maximo ?? LIMITES_PADRAO.premioMaximo),
    porModalidade: payload.porModalidade || payload.modalidades || {},
    porColocacao: payload.porColocacao || payload.colocacoes || {},
  };
}

function normalizeLoterias(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_TABLES.loterias;
  const payload = raw.data || raw;
  const loteriasRaw = Array.isArray(payload) ? payload : (payload.loterias || []);
  const horariosRaw = payload.horarios || payload.horarios_extracao || [];

  const loterias = loteriasRaw.length > 0
    ? loteriasRaw.map(l => ({
        ...l,
        id: l.slug || l.id,
        slug: l.slug || l.id,
        nome: l.nome,
      }))
    : DEFAULT_TABLES.loterias.loterias;

  let horarios = Array.isArray(horariosRaw) && horariosRaw.length > 0 ? horariosRaw : [];
  if (horarios.length === 0 && loteriasRaw.some(l => Array.isArray(l.horarios))) {
    horarios = loteriasRaw.flatMap(l =>
      (l.horarios || []).map(h => ({
        ...h,
        id: h.codigo || h.id,
        codigo: h.codigo || h.id,
        loteriaId: l.slug || l.id,
        loteriaNome: l.nome,
        hora: h.hora || h.hora_sorteio,
        fechamento: h.fechamento || h.hora_fechamento,
      }))
    );
  }

  return {
    loterias,
    horarios: horarios.length > 0 ? horarios : DEFAULT_TABLES.loterias.horarios,
  };
}

// Local check-bet fallback mirroring backend contract
export function calcularCheckBetLocal(dados, tables = sharedTables) {
  const {
    tipo = 'loterias',
    modalidade,
    colocacao = '1premio',
    palpites = [],
    valor = 0,
    modo = 'cada',
  } = dados || {};

  const pt = tables?.paymentTable || DEFAULT_TABLES.paymentTable;
  const rulesMap = tables?.rules || DEFAULT_TABLES.rules;
  const limits = tables?.limits || DEFAULT_TABLES.limits;

  const list = pt[tipo] || pt.loterias || MODALIDADES_LOTERIAS;
  const modObj = list.find(m => m.id === modalidade || m.code === modalidade || m.nome === modalidade);
  const colObj = (pt.colocacoes || COLOCACOES_LOTERIAS).find(
    c => c.id === colocacao || c.nome === colocacao
  ) || { id: colocacao, fator: 1.0 };

  const rule = (modObj && rulesMap[modObj.id]) || rulesMap[modalidade] || {};
  const qtdPalpites = Array.isArray(palpites) ? palpites.length : 0;
  const numValor = Number(valor) || 0;

  if (qtdPalpites === 0) {
    return { valid: false, error: 'Informe ao menos um palpite.', qtdPalpites: 0, source: 'local' };
  }
  if (numValor <= 0) {
    return { valid: false, error: 'Informe um valor de aposta maior que zero.', qtdPalpites, source: 'local' };
  }

  const valorTotal = modo === 'cada' ? Number((numValor * qtdPalpites).toFixed(2)) : Number(numValor.toFixed(2));
  const valorPorPalpite = modo === 'cada' ? Number(numValor.toFixed(2)) : Math.floor(((numValor / qtdPalpites) + 1e-9) * 100) / 100;

  const modLimit = limits.porModalidade?.[modalidade] || {};
  const valorMin = Number(modLimit.valorMinimo ?? rule.valorMinimo ?? limits.valorMinimo ?? 0.10);
  const valorMax = Number(modLimit.valorMaximo ?? rule.valorMaximo ?? limits.valorMaximo ?? 1000.00);
  const limiteAposta = Number(modLimit.limiteAposta ?? limits.limiteAposta ?? 500.00);
  const premioMax = Number(modLimit.premioMaximo ?? limits.premioMaximo ?? 50000.00);

  if (valorPorPalpite < valorMin) {
    return {
      valid: false,
      error: `Valor mínimo por palpite é R$ ${valorMin.toFixed(2)}.`,
      qtdPalpites,
      valorTotal,
      valorPorPalpite,
      source: 'local',
    };
  }
  if (valorTotal > valorMax || valorTotal > limiteAposta) {
    const teto = Math.min(valorMax, limiteAposta);
    return {
      valid: false,
      error: `Valor máximo por aposta é R$ ${teto.toFixed(2)}.`,
      qtdPalpites,
      valorTotal,
      valorPorPalpite,
      source: 'local',
    };
  }

  const comboKey = `${modObj?.id || modalidade}:${colObj.id}`;
  const combo = pt.cotacoesPorCombinacao?.[comboKey];
  const baseMult = Number(modObj?.multiplicador ?? 1);
  const fatorColocacao = Number(colObj.fator ?? 1);
  const cotacao = combo?.cotacao ? Number(combo.cotacao) : Number((baseMult * fatorColocacao).toFixed(2));
  const premioEstimado = Number((valorPorPalpite * cotacao).toFixed(2));

  if (premioEstimado > premioMax) {
    return {
      valid: false,
      error: `Prêmio estimado (R$ ${premioEstimado.toFixed(2)}) excede o limite de R$ ${premioMax.toFixed(2)}.`,
      qtdPalpites,
      valorTotal,
      valorPorPalpite,
      cotacao,
      fatorColocacao,
      premioEstimado,
      source: 'local',
    };
  }

  return {
    valid: true,
    error: null,
    qtdPalpites,
    valorTotal,
    valorPorPalpite,
    cotacao,
    fatorColocacao,
    premioEstimado,
    arredondamento: modo === 'todos' && qtdPalpites > 1,
    source: 'local',
  };
}

// Module-level shared store for game tables so child components stay in sync without prop-drilling in App.jsx
let sharedTables = readCachedTables();
let tablesFetched = false;
let tablesFetchPromise = null;
const subscribers = new Set();

function notifySubscribers() {
  subscribers.forEach(fn => fn(sharedTables));
}

async function fetchGameTablesOnce(force = false) {
  if (tablesFetched && !force) return sharedTables;
  if (tablesFetchPromise && !force) return tablesFetchPromise;

  tablesFetchPromise = (async () => {
    const [ptRes, rulesRes, limitsRes, lotRes] = await Promise.allSettled([
      api.getPaymentTable(),
      api.getRules(),
      api.getLimits(),
      api.getLoterias(),
    ]);

    const next = {
      paymentTable: ptRes.status === 'fulfilled' ? normalizePaymentTable(ptRes.value) : sharedTables.paymentTable,
      rules: rulesRes.status === 'fulfilled' ? normalizeRules(rulesRes.value) : sharedTables.rules,
      limits: limitsRes.status === 'fulfilled' ? normalizeLimits(limitsRes.value) : sharedTables.limits,
      loterias: lotRes.status === 'fulfilled' ? normalizeLoterias(lotRes.value) : sharedTables.loterias,
    };

    sharedTables = next;
    tablesFetched = true;
    try {
      localStorage.setItem('zbixo_game_tables', JSON.stringify(next));
    } catch { /* ignore storage quota */ }
    notifySubscribers();
    return next;
  })();

  try {
    return await tablesFetchPromise;
  } finally {
    tablesFetchPromise = null;
  }
}

export async function validarApostaShared(dados) {
  try {
    const res = await api.checkBet(dados);
    const payload = res.data || res;
    return {
      valid: payload.valid !== false,
      error: payload.error || null,
      qtdPalpites: Number(payload.qtdPalpites ?? dados.palpites?.length ?? 0),
      valorTotal: Number(payload.valorTotal ?? dados.valor ?? 0),
      valorPorPalpite: Number(payload.valorPorPalpite ?? dados.valor ?? 0),
      cotacao: Number(payload.cotacao ?? 0),
      fatorColocacao: Number(payload.fatorColocacao ?? 1),
      premioEstimado: Number(payload.premioEstimado ?? 0),
      arredondamento: Boolean(payload.arredondamento),
      source: 'api',
    };
  } catch (err) {
    if (err?.status >= 400 && err?.status < 500 && err?.status !== 404) {
      return {
        valid: false,
        error: err.message || 'Aposta inválida.',
        ...(err.data || {}),
        source: 'api',
      };
    }
    return calcularCheckBetLocal(dados, sharedTables);
  }
}

export async function carregarLoteriasPorDataShared(dataIso) {
  try {
    const res = await api.getLoterias(dataIso);
    return normalizeLoterias(res);
  } catch {
    return sharedTables.loterias;
  }
}

export function useGameData() {
  const [tables, setTables] = useState(sharedTables);
  const [loading, setLoading] = useState(!tablesFetched);

  useEffect(() => {
    subscribers.add(setTables);
    if (!tablesFetched) {
      fetchGameTablesOnce().finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
    return () => {
      subscribers.delete(setTables);
    };
  }, []);

  const validarAposta = useCallback((dados) => validarApostaShared(dados), []);
  const carregarLoteriasPorData = useCallback((dataIso) => carregarLoteriasPorDataShared(dataIso), []);

  return {
    paymentTable: tables.paymentTable,
    rules: tables.rules,
    limits: tables.limits,
    loterias: tables.loterias,
    gameTablesLoading: loading,
    validarAposta,
    carregarLoteriasPorData,
  };
}

export function useAppState() {
  const [users, setUsers] = useLocalStorage('zbixo_users', []);
  const [currentUser, setCurrentUser] = useLocalStorage('zbixo_currentUser', null);
  const [apostas, setApostas] = useLocalStorage('zbixo_apostas', []);
  const [transacoes, setTransacoes] = useLocalStorage('zbixo_transacoes', []);
  const [resultados, setResultados] = useLocalStorage('zbixo_resultados', []);
  const {
    paymentTable,
    rules,
    limits,
    loterias,
    gameTablesLoading,
    validarAposta,
    carregarLoteriasPorData,
  } = useGameData();

  const syncAuthenticatedData = useCallback(async () => {
    const token = (() => {
      try { return localStorage.getItem('zbixo_token'); } catch { return null; }
    })();
    if (!token) return null;

    const [meRes, apRes, resRes] = await Promise.allSettled([
      api.getMe(),
      api.getApostas(),
      api.getResultados(),
    ]);

    let updatedUser = null;
    if (meRes.status === 'fulfilled' && meRes.value) {
      const u = meRes.value.user || meRes.value;
      if (u && (u.cpf || u.id)) {
        updatedUser = u;
        setCurrentUser(prev => ({ ...(prev || {}), ...u }));
        setUsers(prev => prev.map(item => (
          (item.cpf && u.cpf && item.cpf === u.cpf) || (item.id && u.id && item.id === u.id)
            ? { ...item, ...u }
            : item
        )));
      }
    }
    if (apRes.status === 'fulfilled' && Array.isArray(apRes.value)) {
      setApostas(apRes.value);
    }
    if (resRes.status === 'fulfilled' && resRes.value) {
      const list = Array.isArray(resRes.value?.resultados)
        ? resRes.value.resultados
        : Array.isArray(resRes.value)
          ? resRes.value
          : null;
      if (list) setResultados(list);
    }
    return updatedUser;
  }, [setCurrentUser, setUsers, setApostas, setResultados]);

  // Sync authenticated profile / bets when token exists + periodic live polling (15s)
  useEffect(() => {
    const token = (() => {
      try { return localStorage.getItem('zbixo_token'); } catch { return null; }
    })();
    if (!token) return undefined;

    syncAuthenticatedData().catch(() => { /* fallback to localStorage */ });

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncAuthenticatedData().catch(() => {});
    }, 15000);

    return () => clearInterval(intervalId);
  }, [currentUser?.id, currentUser?.cpf, syncAuthenticatedData]);

  // Atualiza saldo do usuário atual
  const atualizarSaldo = useCallback((valor) => {
    if (!currentUser) return;
    const novoSaldo = (currentUser.saldo || 0) + valor;
    const userAtualizado = { ...currentUser, saldo: Math.max(0, novoSaldo) };
    setCurrentUser(userAtualizado);
    setUsers(prev => prev.map(u => u.cpf === currentUser.cpf ? userAtualizado : u));
    return Math.max(0, novoSaldo);
  }, [currentUser, setCurrentUser, setUsers]);

  // Registrar depósito PIX
  const registrarDeposito = useCallback((valor, txid, { onlyLog = false } = {}) => {
    if (!currentUser) return;
    const transacao = {
      id: txid || `DEP-${Date.now()}`,
      tipo: 'deposito',
      valor,
      status: 'confirmado',
      data: new Date().toISOString(),
      userCpf: currentUser.cpf,
    };
    setTransacoes(prev => [transacao, ...prev]);
    if (!onlyLog) {
      atualizarSaldo(valor);
    }
  }, [currentUser, setTransacoes, atualizarSaldo]);

  // Registrar saque
  const registrarSaque = useCallback((valor, chavePix, tipoChave) => {
    if (!currentUser) return { ok: false, msg: 'Usuário não autenticado' };
    const saldoAtual = currentUser.saldo || 0;
    const cashoutTaxRate = Number(limits?.cashoutTax ?? limits?.cashout_tax ?? 0);
    const taxa = Number((valor * cashoutTaxRate).toFixed(2));
    const totalDebitar = valor + taxa;
    if (saldoAtual < totalDebitar) return { ok: false, msg: 'Saldo insuficiente' };
    if (valor < 20) return { ok: false, msg: 'Saque mínimo é R$ 20,00' };
    if (valor > 5000) return { ok: false, msg: 'Saque máximo é R$ 5.000,00' };

    const transacao = {
      id: `SAQ-${Date.now()}`,
      tipo: 'saque',
      valor,
      taxa,
      chavePix,
      tipoChave,
      status: 'pendente',
      data: new Date().toISOString(),
      userCpf: currentUser.cpf,
    };
    setTransacoes(prev => [transacao, ...prev]);
    atualizarSaldo(-totalDebitar);
    return { ok: true, msg: 'Saque solicitado com sucesso!' };
  }, [currentUser, limits, setTransacoes, atualizarSaldo]);

  const refreshUserBalance = useCallback(async () => {
    const token = (() => {
      try { return localStorage.getItem('zbixo_token'); } catch { return null; }
    })();
    if (!token || !currentUser) return null;
    try {
      const updatedUser = await syncAuthenticatedData();
      if (updatedUser) {
        return { ...currentUser, ...updatedUser };
      }
    } catch {
      // keep local state if backend unavailable
    }
    return null;
  }, [currentUser, syncAuthenticatedData]);

  // Registrar aposta (mantém retorno síncrono para compatibilidade e sincroniza com API quando autenticado)
  const registrarAposta = useCallback((aposta) => {
    if (!currentUser) return { ok: false, msg: 'Não autenticado' };
    const saldoAtual = Number(currentUser.saldo || 0);
    const totalLocal = Number(aposta.valor || 0);
    if (saldoAtual < totalLocal) return { ok: false, msg: 'Saldo insuficiente' };

    const tempId = `LOCAL-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    const novaAposta = {
      ...aposta,
      id: tempId,
      codigo: tempId,
      userCpf: currentUser.cpf,
      user_id: currentUser.id,
      status: 'ativa',
      data: new Date().toISOString(),
    };
    setApostas(prev => [novaAposta, ...prev]);
    atualizarSaldo(-totalLocal);

    const token = (() => {
      try { return localStorage.getItem('zbixo_token'); } catch { return null; }
    })();
    if (token) {
      const apiPayload = {
        ...aposta,
        valor: aposta.valorInformado ?? aposta.valor,
        modo: aposta.modo || aposta.modoValor || 'cada',
      };
      api.apostar(apiPayload)
        .then((res) => {
          const srv = res?.aposta;
          if (srv?.id) {
            setApostas(prev => prev.map(item => (
              item.id === tempId
                ? {
                    ...item,
                    ...srv,
                    id: srv.id,
                    codigo: res.codigo || srv.codigo || item.codigo,
                    valor: Number(srv.valor ?? item.valor),
                  }
                : item
            )));
          }
          refreshUserBalance();
        })
        .catch(() => {
          // rollback optimistic deduction if server explicitly rejects or refresh state
          refreshUserBalance();
        });
    }

    return { ok: true, codigo: tempId, id: tempId };
  }, [currentUser, setApostas, atualizarSaldo, refreshUserBalance]);

  const marcarApostaCancelada = useCallback((apostaId) => {
    setApostas(prev => prev.map(a => (
      (a.id === apostaId || a.idPule === apostaId)
        ? { ...a, status: 'cancelada', isCanceled: true, canCancel: false }
        : a
    )));
  }, [setApostas]);

  // Buscar apostas do usuário atual
  const apostasDoUsuario = currentUser
    ? apostas.filter(a => a.userCpf === currentUser.cpf || a.user_id === currentUser.id)
    : [];

  // Buscar transações do usuário atual
  const transacoesDoUsuario = currentUser
    ? transacoes.filter(t => t.userCpf === currentUser.cpf || t.user_id === currentUser.id)
    : [];

  return {
    users, setUsers,
    currentUser, setCurrentUser,
    apostas: apostasDoUsuario,
    transacoes: transacoesDoUsuario,
    resultados, setResultados,
    paymentTable,
    rules,
    limits,
    loterias,
    gameTablesLoading,
    validarAposta,
    carregarLoteriasPorData,
    atualizarSaldo,
    refreshUserBalance,
    refreshApostasEResultados: syncAuthenticatedData,
    marcarApostaCancelada,
    registrarDeposito,
    registrarSaque,
    registrarAposta,
  };
}
