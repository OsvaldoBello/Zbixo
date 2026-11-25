process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../src/services/server');
const dataStore = require('../src/services/dataStore');
const { getJwtSecret } = require('../src/utils/jwtConfig');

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

test('Wallet, PIX minimum R$1, idempotent webhook, balance/change & withdraw limits', async () => {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({
    nome: 'Teste Wallet',
    cpf: '11122233344',
    saldo: 10,
    saldo_premio: 50,
    saldo_bonus: 5
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    // 1. Minimum recharge = R$ 1.00
    const minRes = await request(server, 'GET', '/api/v1/app/recharge/minimum');
    assert.equal(minRes.status, 200);
    assert.equal(minRes.body.minimum, 1);

    // Reject below minimum
    const lowRes = await request(server, 'POST', '/api/v1/app/recharge', { amount: 0.5, account: 'JB' }, token);
    assert.equal(lowRes.status, 400);

    // 2. Create PIX charge
    const chargeRes = await request(server, 'POST', '/api/v1/app/recharge', { amount: 25, account: 'JB' }, token);
    assert.equal(chargeRes.status, 200);
    assert.ok(chargeRes.body.id);
    assert.ok(chargeRes.body.copiaCola);
    assert.ok(chargeRes.body.qrCode);

    // 3. Confirm PIX via webhook & verify idempotency (second call does NOT double-credit)
    const wh1 = await request(server, 'POST', '/api/webhook', {
      type: 'payment_intent.succeeded',
      data: { object: { id: chargeRes.body.externalId } }
    });
    assert.equal(wh1.status, 200);
    assert.equal(wh1.body.credited, true);

    const wh2 = await request(server, 'POST', '/api/webhook', {
      type: 'payment_intent.succeeded',
      data: { object: { id: chargeRes.body.externalId } }
    });
    assert.equal(wh2.status, 200);
    assert.equal(wh2.body.alreadyProcessed, true);

    let updated = await dataStore.findUserById(user.id);
    assert.equal(Number(updated.saldo), 35); // 10 + 25 = 35 (only credited once)

    // 4. Convert PREMIO -> SALDO via /balance/change
    const chgFail = await request(server, 'POST', '/api/v1/app/balance/change', { jb: 999 }, token);
    assert.equal(chgFail.status, 400);

    const chgOk = await request(server, 'POST', '/api/v1/app/balance/change', { jb: 30 }, token);
    assert.equal(chgOk.status, 200);
    updated = await dataStore.findUserById(user.id);
    assert.equal(Number(updated.saldo), 65); // 35 + 30
    assert.equal(Number(updated.saldo_premio), 20); // 50 - 30

    // 5. Withdraw limits: min R$20, max R$5000, debit atomically, list via GET /withdraw
    const wMin = await request(server, 'POST', '/api/v1/app/withdraw', { amount: 10, pixKey: '11122233344', pixType: 'CPF' }, token);
    assert.equal(wMin.status, 400);

    const wMax = await request(server, 'POST', '/api/v1/app/withdraw', { amount: 5001, pixKey: '11122233344', pixType: 'CPF' }, token);
    assert.equal(wMax.status, 400);

    const wOk = await request(server, 'POST', '/api/v1/app/withdraw', { amount: 25, pixKey: '11122233344', pixType: 'CPF' }, token);
    assert.equal(wOk.status, 200);
    assert.equal(Number(wOk.body.amount), 25);

    updated = await dataStore.findUserById(user.id);
    assert.equal(Number(updated.saldo), 40); // 65 - 25

    const listW = await request(server, 'GET', '/api/v1/app/withdraw', undefined, token);
    assert.equal(listW.status, 200);
    assert.equal(listW.body.length, 1);
    assert.equal(Number(listW.body[0].amount), 25);

    // 6. Sandbox confirm gate in NODE_ENV=production & JWT_SECRET enforcement
    const prevEnv = process.env.NODE_ENV;
    const prevSandbox = process.env.ZBIXO_PIX_SANDBOX;
    const prevSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.ZBIXO_PIX_SANDBOX;

      const blockedRes = await request(server, 'POST', '/api/pagamentos/sandbox-confirm', {
        chargeId: chargeRes.body.id
      }, token);
      assert.equal(blockedRes.status, 403);

      delete process.env.JWT_SECRET;
      assert.throws(() => getJwtSecret(), /JWT_SECRET/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevSandbox === undefined) delete process.env.ZBIXO_PIX_SANDBOX;
      else process.env.ZBIXO_PIX_SANDBOX = prevSandbox;
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});
