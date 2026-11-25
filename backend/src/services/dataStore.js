const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const pool = require('../db');

const CASINO_FALLBACK_GAMES = [
  { name: 'Mega Pescaria', category: 'Pescaria', gameCode: 'TD_74', imageUrl: 'https://trendytreasures.art/game/TD/FISH/TD_74.png', vendorCode: 'TD', vendorName: 'Tada' },
  { name: 'Pescaria Feliz', category: 'Pescaria', gameCode: 'TD_82', imageUrl: 'https://trendytreasures.art/game/TD/FISH/TD_82.png', vendorCode: 'TD', vendorName: 'Tada' },
  { name: 'Boa Sorte M', category: 'Caça-níqueis', gameCode: 'CQ9_133', imageUrl: 'https://trendytreasures.art/game/CQ9/Slots/CQ9_133.png', vendorCode: 'CQ9', vendorName: 'CQ9' },
  { name: 'Rei do Oceano Jackpot', category: 'Pescaria', gameCode: 'TD_289', imageUrl: 'https://trendytreasures.art/game/TD/FISH/TD_289.png', vendorCode: 'TD', vendorName: 'Tada' },
  { name: 'Coelhinho da Sorte', category: 'Caça-níqueis', gameCode: 'PGS_1543462', imageUrl: 'https://trendytreasures.art/game/PGS/Slots/PGS_1543462.png', vendorCode: 'PGS', vendorName: 'PG Soft' },
  { name: 'Tigrinho', category: 'Caça-níqueis', gameCode: 'PGS_126', imageUrl: 'https://trendytreasures.art/game/PGS/Slots/PGS_126.png', vendorCode: 'PGS', vendorName: 'PG Soft' },
  { name: 'Aviãozinho', category: 'Minijogos', gameCode: 'SPB_aviator', imageUrl: 'https://trendytreasures.art/game/SPB/MINI/SPB_aviator.png', vendorCode: 'SPB', vendorName: 'Spribe' },
  { name: 'Touro da Sorte', category: 'Caça-níqueis', gameCode: 'PGS_98', imageUrl: 'https://trendytreasures.art/game/PGS/Slots/PGS_98.png', vendorCode: 'PGS', vendorName: 'PG Soft' }
];

function loadCapturedCasinoGames() {
  try {
    const p = path.resolve(__dirname, '../../../sistema_completo/captured_casino_api_v1_app_casino_games_200.json');
    if (fs.existsSync(p)) {
      const json = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (Array.isArray(json?.response?.games) && json.response.games.length > 0) {
        return json.response.games;
      }
    }
  } catch { /* fallback below */ }
  return CASINO_FALLBACK_GAMES;
}

const DEFAULT_HOROSCOPOS = {
  aries: { sign: 'aries', bicho_grupo: 1, bicho_nome: 'Avestruz', lucky_numbers: ['12', '24', '36', '48', '05'], description: 'Dia favorável para tomar iniciativa e apostar com estratégia.' },
  touro: { sign: 'touro', bicho_grupo: 2, bicho_nome: 'Águia', lucky_numbers: ['09', '17', '31', '44', '78'], description: 'Estabilidade e foco nos números que você acompanha há mais tempo.' },
  gemeos: { sign: 'gemeos', bicho_grupo: 3, bicho_nome: 'Burro', lucky_numbers: ['04', '15', '28', '52', '63'], description: 'Boas conversas podem render palpites certeiros de dezenas.' },
  cancer: { sign: 'cancer', bicho_grupo: 4, bicho_nome: 'Borboleta', lucky_numbers: ['02', '19', '33', '57', '81'], description: 'Intuição em alta hoje para palpites ligados à família e sonhos.' },
  leao: { sign: 'leao', bicho_grupo: 5, bicho_nome: 'Cachorro', lucky_numbers: ['08', '21', '42', '66', '90'], description: 'Confiança e ousadia favorecem centenas e milhares diretas.' },
  virgem: { sign: 'virgem', bicho_grupo: 6, bicho_nome: 'Cabra', lucky_numbers: ['11', '23', '39', '54', '72'], description: 'Organização e análise dos atrasados podem destacar boas oportunidades.' },
  libra: { sign: 'libra', bicho_grupo: 7, bicho_nome: 'Carneiro', lucky_numbers: ['06', '18', '29', '45', '69'], description: 'Equilíbrio entre cautela e ousadia nas combinações de duque e terno.' },
  escorpiao: { sign: 'escorpiao', bicho_grupo: 8, bicho_nome: 'Camelo', lucky_numbers: ['07', '13', '37', '59', '84'], description: 'Instinto afiado para perceber padrões repetidos nos sorteios.' },
  sagitario: { sign: 'sagitario', bicho_grupo: 9, bicho_nome: 'Cobra', lucky_numbers: ['10', '25', '41', '62', '95'], description: 'Energia expansiva favorece apostas combinadas e Sorte Extra.' },
  capricornio: { sign: 'capricornio', bicho_grupo: 10, bicho_nome: 'Coelho', lucky_numbers: ['03', '16', '34', '51', '77'], description: 'Disciplina e gestão do saldo garantem consistência ao longo do dia.' },
  aquario: { sign: 'aquario', bicho_grupo: 11, bicho_nome: 'Cavalo', lucky_numbers: ['14', '26', '47', '68', '88'], description: 'Ideias diferentes podem trazer combinações inesperadas de sucesso.' },
  peixes: { sign: 'peixes', bicho_grupo: 12, bicho_nome: 'Elefante', lucky_numbers: ['01', '20', '38', '55', '99'], description: 'Sensibilidade e sonhos trazem sinais claros de grupo e dezena.' }
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function buildInitialMemoryStore() {
  const dateStr = todayIso();
  return {
    nextUnitSeq: 1031500,
    nextPuleSeq: 264439000,
    tenantBase: {
      idBase: 8,
      slug: 'megabixo',
      domain: 'mega-bixo.com',
      title: 'MEGABIXO',
      backgroundColor: '#000000',
      backgroundColorHome: '#000000',
      fontColor: '#ffffff',
      fontColorHome: '#FFFFFF',
      highlightColor: '#c9a058',
      allow_cassino: 1,
      enable_cassino: 1,
      enable_farm: 1,
      enable_raffle: 1,
      enable_roulette: 1,
      enable_showball: 1,
      enable_sportsbook: 1,
      enable_cashout_tax: 1,
      cashout_tax: 0,
      minimum_recharge: 1,
      limit_withdraw_min: 20,
      limit_withdraw_max: 5000,
      limit_withdraw_daily: 20000,
      limit_qtd_withdraw_daily: 20,
      link_support: 'https://wa.me/5551981070610',
      collector: {
        idUnit: 20252,
        whatsapp: '(51) 9 8107-0610',
        fullName: 'PROMOTORA MARIANE',
        slug: '8nx96uHm'
      }
    },
    users: [],
    refreshTokens: [],
    emailVerifications: [],
    kycValidations: [],
    notifications: [],
    pushSubscriptions: [],
    promocoes: [
      { id: '11111111-1111-1111-1111-111111111101', title: 'Bônus Recarga PIX 10%', description: 'Ganhe 10% de bônus extras na recarga PIX acima de R$ 20,00.', bonus_percent: 10, min_deposit: 20, active: true },
      { id: '11111111-1111-1111-1111-111111111102', title: 'Milhar Brinde Ativa', description: 'Concorra ao Milhar Brinde de R$ 1.000,00 em pules elegíveis.', bonus_percent: 0, min_deposit: 1, active: true }
    ],
    pixCharges: [],
    transacoes: [],
    withdrawRequests: [],
    apostas: [],
    resultados: [],
    milharBrindeSorteios: [
      {
        id: crypto.randomUUID(),
        winner: 'Unidade: 656840',
        prize: 2400,
        created_at: new Date().toISOString(),
        data: {
          idPuleLottery: 357917446,
          award: 2400,
          amount: 3,
          idPule: 264438315,
          idUnit: 656840,
          loteria: 'NAC10',
          loteriaTitle: 'LT NACIONAL 10HS',
          modalidade: 'MILHAR',
          numero: '1404',
          colocacao: '1/10 PRÊMIO'
        }
      }
    ],
    fazendinhaPools: [
      { idFarm: '04f96dff-3dfc-47da-b1a1-b46ce7853c1a', idLottery: 19, idBase: 8, price: 2, award: 1640, title: 'LT PT RIO 21HS', type: 'CENTENA', executionAt: `${dateStr}T21:15:00.000Z`, executionDate: dateStr, lock: '21:15', useds: [], disabled: 0 },
      { idFarm: '3e5e4dbc-2756-4e3b-ad62-e0da42e35dc7', idLottery: 19, idBase: 8, price: 1, award: 820, title: 'LT PT RIO 21HS', type: 'CENTENA', executionAt: `${dateStr}T21:15:00.000Z`, executionDate: dateStr, lock: '21:15', useds: [], disabled: 0 },
      { idFarm: 'fb2c852b-ff60-4e54-a378-1458b57c4df5', idLottery: 19, idBase: 8, price: 10, award: 820, title: 'LT PT RIO 21HS', type: 'DEZENA', executionAt: `${dateStr}T21:15:00.000Z`, executionDate: dateStr, lock: '21:15', useds: [], disabled: 0 },
      { idFarm: 'a1b2c3d4-0001-4000-8000-000000000004', idLottery: 19, idBase: 8, price: 2, award: 164, title: 'LT PT RIO 21HS', type: 'DEZENA', executionAt: `${dateStr}T21:15:00.000Z`, executionDate: dateStr, lock: '21:15', useds: [], disabled: 0 },
      { idFarm: 'a1b2c3d4-0001-4000-8000-000000000005', idLottery: 19, idBase: 8, price: 1, award: 21, title: 'LT PT RIO 21HS', type: 'GRUPO', executionAt: `${dateStr}T21:15:00.000Z`, executionDate: dateStr, lock: '21:15', useds: [], disabled: 0 }
    ],
    fazendinhaApostas: [],
    rifas: [
      {
        raffleId: 'rf_zbixo_2026_open',
        baseId: '8',
        title: 'Rifinha ZBIXO Especial — R$ 5.000,00',
        description: '10.000 cotas a R$ 0,50 com sorteio pela Federal!',
        imageUrl: null,
        type: 'DEZ_MIL',
        status: 'OPEN',
        totalQuotas: 10000,
        price: 0.5,
        awardValue: 5000,
        winningQuota: null,
        result: [],
        isEnabled: true,
        executionDate: new Date(Date.now() + 7 * 86400000).toISOString(),
        openingDate: new Date().toISOString()
      },
      {
        raffleId: '6a47b89285e6095b8929866d',
        baseId: '8',
        title: 'A sorte é para quem acredita!!',
        description: 'Número de cotas: 100mil | Valor da cota: R$ 0,25 | Premiação: R$ 10.000,00',
        imageUrl: 'https://s3.sa-east-1.amazonaws.com/zoo-uploads/raffles/9d8a5d55-0467-4c81-8835-7b6127950571.jpeg',
        type: 'CEM_MIL',
        status: 'CLOSED',
        totalQuotas: 100000,
        price: 0.25,
        awardValue: 10000,
        winningQuota: 42150,
        result: [{ quota: 42150 }],
        isEnabled: true,
        executionDate: '2026-08-01T13:26:42.000Z',
        openingDate: '2026-07-03T13:26:42.000Z'
      }
    ],
    rifaTickets: [],
    raspadinhaSaldos: new Map(),
    raspadinhaJogadas: [],
    roletinhaJogadas: [],
    casinoGames: loadCapturedCasinoGames(),
    casinoSessions: [],
    casinoRounds: [],
    horoscopos: DEFAULT_HOROSCOPOS
  };
}

let memoryStore = buildInitialMemoryStore();
let pgCircuitOpenUntil = 0;

function isPoolPatched() {
  return Boolean(pool.query?.mock) || (pool._nativeQuery && pool.query !== pool._nativeQuery);
}

function isConnectionOrSchemaError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  if (['ENOTFOUND', 'ENOENT', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNRESET', '57P01', '42P01', '42883'].includes(code)) {
    return true;
  }
  return /ENOTFOUND|ENOENT|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|DB_TIMEOUT|does not exist|connection terminated|timeout exceeded/i.test(msg);
}

function isPgActive() {
  if (process.env.ZBIXO_OFFLINE === 'true') return false;
  if (isPoolPatched()) return true;
  if (process.env.NODE_ENV === 'test' && process.env.ZBIXO_TEST_PG !== '1') return false;
  if (Date.now() < pgCircuitOpenUntil) return false;
  return Boolean(pool.isConfigured);
}

async function pgQuery(sql, params = []) {
  if (!isPgActive()) return null;
  try {
    return await pool.query(sql, params);
  } catch (err) {
    if (process.env.ZBIXO_STRICT_PG === '1') throw err;
    if (!isPoolPatched() && isConnectionOrSchemaError(err)) {
      pgCircuitOpenUntil = Date.now() + 15000;
    }
    return null;
  }
}

function getMemoryStore() {
  return memoryStore;
}

function resetMemoryStore() {
  memoryStore = buildInitialMemoryStore();
  return memoryStore;
}

function normalizeUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    idUnit: row.id_unit || row.idUnit || 1031441,
    nome: row.nome,
    cpf: row.cpf,
    whatsapp: row.whatsapp || null,
    data_nascimento: row.data_nascimento,
    email: row.email || null,
    email_confirmado: Boolean(row.email_confirmado),
    email_pendente: row.email_pendente || null,
    pix_key: row.pix_key || row.whatsapp || null,
    pix_type: row.pix_type || 'CPF',
    slug_friend: row.slug_friend || row.codigo,
    referred_by: row.referred_by || null,
    kyc_status: row.kyc_status || 'pending',
    kyc_validated_at: row.kyc_validated_at || null,
    milhar_gift_balance: Number(row.milhar_gift_balance || 0),
    unidade: row.unidade,
    codigo: row.codigo,
    saldo: Number(row.saldo || 0),
    saldo_premio: Number(row.saldo_premio || 0),
    saldo_bonus: Number(row.saldo_bonus || 0),
    must_reset_password: Boolean(row.must_reset_password),
    ativo: row.ativo !== false,
    senha_hash: row.senha_hash,
    created_at: row.created_at || new Date().toISOString()
  };
}

async function createTestUser({
  nome = 'Usuário Teste',
  cpf = '00011122233',
  whatsapp = '51999999999',
  data_nascimento = '1995-05-15',
  senha = 'Password123!',
  saldo = 0,
  saldo_premio = 0,
  saldo_bonus = 0,
  email = null,
  email_confirmado = false,
  referred_by = null
} = {}) {
  const cpfClean = String(cpf).replace(/\D/g, '');
  const hash = await bcrypt.hash(senha, 6);
  const slugFriend = crypto.randomBytes(4).toString('hex').toUpperCase();
  const unitNum = memoryStore.nextUnitSeq++;
  const user = {
    id: crypto.randomUUID(),
    idUnit: unitNum,
    nome,
    cpf: cpfClean,
    whatsapp,
    data_nascimento,
    email,
    email_confirmado,
    email_pendente: null,
    pix_key: cpfClean,
    pix_type: 'CPF',
    slug_friend: slugFriend,
    referred_by,
    kyc_status: 'pending',
    kyc_validated_at: null,
    milhar_gift_balance: 0,
    unidade: `#${unitNum}`,
    codigo: slugFriend.slice(0, 7),
    saldo: Number(saldo),
    saldo_premio: Number(saldo_premio),
    saldo_bonus: Number(saldo_bonus),
    must_reset_password: false,
    ativo: true,
    senha_hash: hash,
    created_at: new Date().toISOString()
  };
  memoryStore.users.push(user);
  if (isPgActive() && !isPoolPatched()) {
    try {
      await pool.query('DELETE FROM public.users WHERE cpf = $1 OR unidade = $2', [user.cpf, user.unidade]);
      await pool.query(
        `INSERT INTO public.users (id, nome, cpf, whatsapp, data_nascimento, senha_hash, unidade, codigo, slug_friend, referred_by, email, email_confirmado, pix_key, pix_type, saldo, saldo_premio, saldo_bonus, ativo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'CPF', $14, $15, $16, TRUE)`,
        [
          user.id,
          user.nome,
          user.cpf,
          user.whatsapp,
          user.data_nascimento,
          user.senha_hash,
          user.unidade,
          user.codigo,
          user.slug_friend,
          user.referred_by,
          user.email,
          user.email_confirmado,
          user.pix_key,
          user.saldo,
          user.saldo_premio,
          user.saldo_bonus
        ]
      );
    } catch (err) {
      if (process.env.ZBIXO_STRICT_PG === '1') throw err;
    }
  }
  return user;
}

async function findUserById(userId) {
  if (isPgActive()) {
    try {
      const r = await pool.query('SELECT * FROM public.users WHERE id = $1 LIMIT 1', [userId]);
      if (r.rows.length > 0) return normalizeUserRow(r.rows[0]);
    } catch { /* fallback if PG not migrated locally */ }
  }
  return memoryStore.users.find((u) => u.id === userId) || null;
}

async function findUserByIdentifier(identifier) {
  const clean = String(identifier || '').replace(/\D/g, '');
  if (isPgActive()) {
    try {
      const r = await pool.query('SELECT * FROM public.users WHERE cpf = $1 AND ativo = TRUE LIMIT 1', [clean]);
      if (r.rows.length > 0) return normalizeUserRow(r.rows[0]);
    } catch { /* fallback */ }
  }
  return memoryStore.users.find((u) => u.cpf === clean && u.ativo) || null;
}

async function createUser(payload) {
  const cpfClean = String(payload.cpf || '').replace(/\D/g, '');
  const senhaHash = await bcrypt.hash(payload.senha, 10);
  const slugFriend = (payload.slugFriend || crypto.randomBytes(4).toString('hex')).toUpperCase().slice(0, 8);
  const unitNum = memoryStore.nextUnitSeq++;
  const unidade = `#${crypto.randomInt(100000, 999999)}`;
  const codigo = slugFriend.slice(0, 7);

  if (isPgActive()) {
    try {
      const res = await pool.query(
        `INSERT INTO public.users (nome, cpf, whatsapp, data_nascimento, senha_hash, unidade, codigo, slug_friend, referred_by, email, pix_key, pix_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'CPF')
         RETURNING *`,
        [payload.nome, cpfClean, payload.whatsapp || null, payload.dataNascimento, senhaHash, unidade, codigo, slugFriend, payload.referredBy || null, payload.email || null, cpfClean]
      );
      if (res?.rows?.[0]) {
        const created = normalizeUserRow(res.rows[0]);
        if (!memoryStore.users.some((u) => u.id === created.id)) {
          memoryStore.users.push(created);
        }
        return created;
      }
    } catch (err) {
      if (err.code === '23505') throw err;
    }
  }

  if (memoryStore.users.some((u) => u.cpf === cpfClean)) {
    const err = new Error('CPF já cadastrado.');
    err.code = '23505';
    throw err;
  }

  const user = {
    id: crypto.randomUUID(),
    idUnit: unitNum,
    nome: payload.nome,
    cpf: cpfClean,
    whatsapp: payload.whatsapp || null,
    data_nascimento: payload.dataNascimento,
    email: payload.email || null,
    email_confirmado: false,
    email_pendente: null,
    pix_key: cpfClean,
    pix_type: 'CPF',
    slug_friend: slugFriend,
    referred_by: payload.referredBy || null,
    kyc_status: 'pending',
    kyc_validated_at: null,
    milhar_gift_balance: 0,
    unidade,
    codigo,
    saldo: 0,
    saldo_premio: 0,
    saldo_bonus: 0,
    must_reset_password: false,
    ativo: true,
    senha_hash: senhaHash,
    created_at: new Date().toISOString()
  };
  memoryStore.users.push(user);
  return user;
}

module.exports = {
  isPgActive,
  isPoolPatched,
  isConnectionOrSchemaError,
  pgQuery,
  pool,
  getMemoryStore,
  resetMemoryStore,
  createTestUser,
  findUserById,
  findUserByIdentifier,
  createUser,
  normalizeUserRow
};
