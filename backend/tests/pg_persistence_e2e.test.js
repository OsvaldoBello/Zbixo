process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/services/server');
const dataStore = require('../src/services/dataStore');
const pool = require('../src/db');

async function request(server, method, urlPath, body, token) {
  const addr = server.address();
  const payload = body !== undefined ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method,
        headers: {
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
          } catch {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Full E2E journey persists to PostgreSQL layer when pool is configured', async (t) => {
  dataStore.resetMemoryStore();
  const sqlLog = [];
  const origQuery = pool.query.bind(pool);
  const origConfigured = pool.isConfigured;

  pool.isConfigured = true;
  pool.query = async (sql, params) => {
    sqlLog.push(String(sql).replace(/\s+/g, ' ').trim());
    return { rows: [] };
  };
  t.after(() => {
    pool.query = origQuery;
    pool.isConfigured = origConfigured;
  });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    // 1. Register & Login
    const reg = await request(server, 'POST', '/api/auth/register', {
      nome: 'E2E User',
      cpf: '88899900011',
      whatsapp: '51998887777',
      dataNascimento: '1991-04-12',
      senha: 'Password123'
    });
    assert.equal(reg.status, 201);
    const token = reg.body.token;
    const today = new Date().toISOString().slice(0, 10);

    // 2. PIX Recharge + Webhook
    const charge = await request(server, 'POST', '/api/v1/app/recharge', { amount: 100, account: 'JB' }, token);
    assert.equal(charge.status, 200);
    await request(server, 'POST', '/api/webhook', {
      type: 'payment_intent.succeeded',
      data: { object: { id: charge.body.externalId } }
    });

    // 3. Email + KYC
    const em = await request(server, 'POST', '/api/v1/app/unit/email/verificacao', { email: 'e2e@zbixo.com' }, token);
    await request(server, 'POST', '/api/v1/app/unit/email/confirmacao', { token: em.body.code }, token);
    await request(server, 'POST', '/api/v1/app/unit/kyc/validate', { cpf: '88899900011', birthDate: '1991-04-12', phone: '51998887777' }, token);

    // 4. Bet Pule, Fazendinha, Rifinha, Raspadinha, Roletinha, Cassino
    await request(server, 'POST', '/api/v1/app/pule', {
      executionDate: today,
      lotteries: [{ idLottery: 'rio', idLotteryHour: 'rio_18', title: 'LT PT RIO 18HS' }],
      predictions: [{ type: 'unit', price: 2, idModality: 'milhar', colocation: '1_premio', prediction: ['7777'] }]
    }, token);

    const farms = await request(server, 'GET', `/api/v1/app/farms/${today}`, undefined, token);
    await request(server, 'POST', '/api/v1/app/farm', { idFarm: farms.body[0].idFarm, executionAt: today, palpites: ['777'] }, token);

    await request(server, 'POST', '/api/v1/app/raffles', { idRaffle: 'rf_zbixo_2026_open', quantity: 2 }, token);
    await request(server, 'POST', '/api/v1/app/scratch/purchase', { quantity: 1 }, token);
    await request(server, 'POST', '/api/v1/app/scratch/bet', {}, token);
    await request(server, 'POST', '/api/v1/app/roulette/bet', { value: 2, type: 'PAR' }, token);
    const gl = await request(server, 'POST', '/api/v1/app/casino/game-launch', { gameCode: 'TD_74' }, token);
    await request(server, 'POST', '/api/v1/app/casino/play', { sessionId: gl.body.sessionId, gameCode: 'TD_74', stake: 2 }, token);

    // 5. Verify PostgreSQL persistence SQL was emitted for EVERY domain!
    const joined = sqlLog.join('\n');
    for (const table of [
      'auth_refresh_tokens',
      'email_verifications',
      'kyc_validations',
      'apostas',
      'fazendinha_apostas',
      'rifa_tickets',
      'raspadinha_saldos',
      'raspadinha_jogadas',
      'roletinha_jogadas',
      'casino_sessions',
      'casino_rounds'
    ]) {
      assert.match(joined, new RegExp(table, 'i'), `Expected SQL persistence query targeting ${table}`);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});
