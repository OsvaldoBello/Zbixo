// src/services/api.js
const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

function getToken() {
  try {
    return localStorage.getItem('zbixo_token');
  } catch {
    return null;
  }
}

function getRefreshToken() {
  try {
    return localStorage.getItem('zbixo_refresh_token');
  } catch {
    return null;
  }
}

let refreshPromise = null;

async function tryRefreshAccessToken() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${BASE}/v1/app/unit-auth/refresh-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.token) {
        try {
          localStorage.setItem('zbixo_token', data.token);
          if (data.refreshToken) {
            localStorage.setItem('zbixo_refresh_token', data.refreshToken);
          }
        } catch { /* ignore storage errors */ }
        return data.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request(path, options = {}) {
  const { timeoutMs = 6000, _isRetry = false, ...fetchOptions } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const token = getToken();
    const res = await fetch(`${BASE}${path}`, {
      ...fetchOptions,
      signal: fetchOptions.signal || controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...fetchOptions.headers,
      },
    });

    if (
      res.status === 401 &&
      !_isRetry &&
      !path.includes('/login') &&
      !path.includes('/refresh-token')
    ) {
      const newToken = await tryRefreshAccessToken();
      if (newToken) {
        clearTimeout(timer);
        return request(path, { ...options, _isRetry: true });
      }
    }

    const text = await res.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }

    if (!res.ok) {
      const err = new Error(data.error || data.message || `Erro HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  // Auth & User / KYC / Email / Friends
  login: (cpf, senha) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ cpf, senha }) }),

  register: (dados) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(dados) }),

  refreshToken: (refreshToken) =>
    request('/v1/app/unit-auth/refresh-token', { method: 'POST', body: JSON.stringify({ refreshToken }) }),

  getMe: () => request('/users/me'),
  getUnitAuth: () => request('/v1/app/unit-auth?slug=megabixo'),
  getEmailStatus: () => request('/v1/app/unit/email'),
  sendEmailVerification: (email) =>
    request('/v1/app/unit/email/verificacao', { method: 'POST', body: JSON.stringify({ email }) }),
  confirmEmailVerification: (token) =>
    request('/v1/app/unit/email/confirmacao', { method: 'POST', body: JSON.stringify({ token }) }),
  validateKyc: (dados) =>
    request('/v1/app/unit/kyc/validate', { method: 'POST', body: JSON.stringify(dados) }),
  getFriends: () => request('/v1/app/friends'),
  getPromocoes: () => request('/v1/app/unit/promocoes/ofertas'),

  // Jogos Loterias / CEF / Auxiliares
  getPaymentTable: () => request('/jogos/payment-table'),
  getRules: () => request('/jogos/rules'),
  getLimits: () => request('/jogos/limits'),
  getLoterias: (data, category) => {
    const search = new URLSearchParams();
    if (data) search.set('data', data);
    if (category) search.set('category', category);
    const qs = search.toString();
    return request(`/jogos/loterias${qs ? `?${qs}` : ''}`);
  },
  simulator: (dados) =>
    request('/jogos/simulator', { method: 'POST', body: JSON.stringify(dados) }),
  massSimulator: (items) =>
    request('/apostas/mass-simulator', { method: 'POST', body: JSON.stringify({ items }) }),
  getHoroscopo: (sign) => request(`/jogos/horoscopo/${encodeURIComponent(sign)}`),
  getAtrasados: (params = {}) =>
    request('/jogos/atrasados', { method: 'POST', body: JSON.stringify(params) }),

  // Apostas & Pules
  checkBet: (dados) =>
    request('/apostas/check-bet', { method: 'POST', body: JSON.stringify(dados) }),
  apostar: (dados) =>
    request('/apostas', { method: 'POST', body: JSON.stringify(dados) }),
  criarPule: (dados) =>
    request('/v1/app/pule', { method: 'POST', body: JSON.stringify(dados) }),
  criarPuleCef: (dados) =>
    request('/v1/app/pule-out', { method: 'POST', body: JSON.stringify(dados) }),
  cancelarPule: (idPule, idPuleLottery) =>
    request('/v1/app/pules/cancel', { method: 'POST', body: JSON.stringify({ idPule, idPuleLottery }) }),
  getApostas: () => request('/apostas'),
  getPules: (data) => request(`/v1/app/pules${data ? `?data=${encodeURIComponent(data)}` : ''}`),
  getRandomPrize: () => request('/v1/app/random-prize'),

  // Fazendinha
  getFarms: (date) => request(`/v1/app/farms/${encodeURIComponent(date)}`),
  comprarFarm: (dados) =>
    request('/v1/app/farm', { method: 'POST', body: JSON.stringify(dados) }),
  getMinhasFarms: (data) => request(`/v1/app/farm${data ? `?data=${encodeURIComponent(data)}` : ''}`),

  // Rifinha
  getRifas: () => request('/v1/app/raffles'),
  comprarRifa: (idRaffle, quantity) =>
    request('/v1/app/raffles', { method: 'POST', body: JSON.stringify({ idRaffle, quantity }) }),
  getMinhasCotasRifa: (raffleId) => request(`/v1/app/raffles/tickets/${encodeURIComponent(raffleId)}`),
  sortearRifa: (raffleId, payload = {}) =>
    request(`/v1/app/raffles/${encodeURIComponent(raffleId)}/draw`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Raspadinha & Roletinha
  scratchPlayer: () => request('/v1/app/scratch/player', { method: 'POST', body: JSON.stringify({}) }),
  scratchPurchase: (quantity, unitPrice) =>
    request('/v1/app/scratch/purchase', {
      method: 'POST',
      body: JSON.stringify(unitPrice ? { quantity, unitPrice } : { quantity })
    }),
  scratchBet: (unitPrice) =>
    request('/v1/app/scratch/bet', {
      method: 'POST',
      body: JSON.stringify(unitPrice ? { unitPrice } : {})
    }),
  rouletteBet: (value, type, chosenNumber) =>
    request('/v1/app/roulette/bet', { method: 'POST', body: JSON.stringify({ value, type, chosenNumber }) }),

  // Cassino, Showball & Sportsbook
  getCasinoGames: (category) =>
    request(`/v1/app/casino/games${category ? `?category=${encodeURIComponent(category)}` : ''}`),
  launchCasino: (gameCode, platform = 'web') =>
    request('/v1/app/casino/game-launch', { method: 'POST', body: JSON.stringify({ gameCode, platform }) }),
  playCasino: (sessionId, gameCode, stake) =>
    request('/v1/app/casino/play', { method: 'POST', body: JSON.stringify({ sessionId, gameCode, stake }) }),
  terminateCasino: (sessionId) =>
    request('/v1/app/casino/terminate', { method: 'POST', body: JSON.stringify({ sessionId }) }),
  launchShowball: () => request('/v1/app/showball/game-launch', { method: 'POST', body: JSON.stringify({}) }),
  playShowball: (stake) =>
    request('/v1/app/showball/play', { method: 'POST', body: JSON.stringify({ stake }) }),
  getSportsEvents: () => request('/v1/app/sports/events'),
  betSports: (eventId, pick, stake) =>
    request('/v1/app/sports/bet', { method: 'POST', body: JSON.stringify({ eventId, pick, stake }) }),

  // Resultados & Relatórios
  getResultados: (params = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') search.set(key, String(val));
    });
    const qs = search.toString();
    return request(`/resultados${qs ? `?${qs}` : ''}`);
  },
  getResultadosStatus: () => request('/resultados/status'),
  getCaixaSummary: (refresh = false) => request(`/resultados/caixa${refresh ? '?refresh=1' : ''}`),
  getCefUpcoming: (game) => request(`/jogos/cef/${encodeURIComponent(game)}`),
  syncResultadosLive: (dados = {}) =>
    request('/resultados/sync', {
      method: 'POST',
      timeoutMs: 20000,
      body: JSON.stringify(dados),
    }),
  subscribeResultadosStream: (onEvent) => {
    if (typeof EventSource === 'undefined') return () => {};
    const es = new EventSource(`${BASE}/resultados/stream`);
    const handler = (ev) => {
      try {
        const parsed = ev?.data ? JSON.parse(ev.data) : {};
        onEvent?.(ev.type, parsed);
      } catch { /* ignore malformed SSE payload */ }
    };
    es.addEventListener('connected', handler);
    es.addEventListener('draw_published', handler);
    es.addEventListener('sync_completed', handler);
    return () => {
      es.removeEventListener('connected', handler);
      es.removeEventListener('draw_published', handler);
      es.removeEventListener('sync_completed', handler);
      es.close();
    };
  },
  simularCicloResultados: (dados = {}) =>
    request('/resultados/simular-ciclo', {
      method: 'POST',
      timeoutMs: 25000,
      body: JSON.stringify(dados),
    }),
  getResultadosLoteriasByDate: (date) =>
    request(`/v1/app/resultados/LOTERIAS/${encodeURIComponent(date)}`),
  postResultadosLotteries: (date, lotteries = []) =>
    request(`/v1/app/resultados/lotteries${date ? `?data=${encodeURIComponent(date)}` : ''}`, {
      method: 'POST',
      body: JSON.stringify({ lotteries }),
    }),
  getRelatorioSaldo: (data) => request(`/v1/app/relatorios/saldo${data ? `?data=${encodeURIComponent(data)}` : ''}`),
  getRelatorioTipo: (tipo, data) => request(`/v1/app/relatorios/${tipo}${data ? `?data=${encodeURIComponent(data)}` : ''}`),

  // Pagamentos & Carteira
  getRechargeMinimum: () => request('/v1/app/recharge/minimum'),
  gerarPix: (valor) =>
    request('/pagamentos/deposito', { method: 'POST', body: JSON.stringify({ valor }) }),
  confirmarPixSandbox: (chargeId) =>
    request('/pagamentos/sandbox-confirm', { method: 'POST', body: JSON.stringify({ chargeId }) }),
  balanceChange: (jb) =>
    request('/v1/app/balance/change', { method: 'POST', body: JSON.stringify({ jb }) }),
  solicitarSaque: (dados) =>
    request('/pagamentos/saque', { method: 'POST', body: JSON.stringify(dados) }),
  getTransacoes: () => request('/pagamentos/transacoes'),
};

export default api;
