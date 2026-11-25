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

test('Fazendinha, Rifinha, Raspadinha & Roletinha full game engines', async () => {
  dataStore.resetMemoryStore();
  const u1 = await dataStore.createTestUser({ nome: 'Jog 1', cpf: '55566677788', saldo: 100 });
  const u2 = await dataStore.createTestUser({ nome: 'Jog 2', cpf: '66677788899', saldo: 100 });
  const tok1 = jwt.sign({ id: u1.id, cpf: u1.cpf }, getJwtSecret(), { expiresIn: '1h' });
  const tok2 = jwt.sign({ id: u2.id, cpf: u2.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    const today = new Date().toISOString().slice(0, 10);

    // === 1. FAZENDINHA ===
    const farmsRes = await request(server, 'GET', `/api/v1/app/farms/${today}`, undefined, tok1);
    assert.equal(farmsRes.status, 200);
    assert.ok(farmsRes.body.length >= 3);
    const dezenaPool = farmsRes.body.find((f) => f.type === 'DEZENA');
    assert.ok(dezenaPool);

    const buyFarm = await request(server, 'POST', '/api/v1/app/farm', {
      idFarm: dezenaPool.idFarm,
      executionAt: today,
      palpites: ['12', '34']
    }, tok1);
    assert.equal(buyFarm.status, 201);
    assert.deepEqual(buyFarm.body.palpites, ['12', '34']);

    // Collision guard for user 2 picking '12'
    const collideFarm = await request(server, 'POST', '/api/v1/app/farm', {
      idFarm: dezenaPool.idFarm,
      executionAt: today,
      palpites: ['12']
    }, tok2);
    assert.equal(collideFarm.status, 409);

    const farmFilter = await request(server, 'GET', `/api/v1/app/farms/${today}?idFarm=${dezenaPool.idFarm}`, undefined, tok1);
    assert.equal(farmFilter.status, 200);
    assert.ok(farmFilter.body[0].useds.includes('12'));

    const myFarms = await request(server, 'GET', `/api/v1/app/farm?data=${today}`, undefined, tok1);
    assert.equal(myFarms.status, 200);
    assert.equal(myFarms.body.length, 1);

    // === 2. RIFINHA ===
    const rafList = await request(server, 'GET', '/api/v1/app/raffles', undefined, tok1);
    assert.equal(rafList.status, 200);
    assert.ok(rafList.body.content.some((r) => r.raffleId === 'rf_zbixo_2026_open'));

    const buyRaf = await request(server, 'POST', '/api/v1/app/raffles', {
      idRaffle: 'rf_zbixo_2026_open',
      quantity: 3
    }, tok1);
    assert.equal(buyRaf.status, 201);
    assert.equal(buyRaf.body.tickets.length, 3);

    const closedRaf = await request(server, 'POST', '/api/v1/app/raffles', {
      idRaffle: '6a47b89285e6095b8929866d',
      quantity: 1
    }, tok1);
    assert.equal(closedRaf.status, 400);

    const pagTickets = await request(server, 'GET', '/api/v1/app/raffles/rf_zbixo_2026_open/tickets?size=50&page=1', undefined, tok1);
    assert.equal(pagTickets.status, 200);
    assert.equal(pagTickets.body.content.length, 3);

    const myTickets = await request(server, 'GET', '/api/v1/app/raffles/tickets/rf_zbixo_2026_open', undefined, tok1);
    assert.equal(myTickets.status, 200);
    assert.equal(myTickets.body.length, 3);

    // Draw raffle with winningQuota matching user 1's first ticket
    const winningQuota = buyRaf.body.tickets[0].ticketNumber;
    const drawRaf = await request(server, 'POST', '/api/v1/app/raffles/rf_zbixo_2026_open/draw', {
      winningQuota
    }, tok1);
    assert.equal(drawRaf.status, 200);
    assert.equal(drawRaf.body.raffle.status, 'CLOSED');
    assert.equal(drawRaf.body.raffle.winningQuota, winningQuota);
    assert.equal(drawRaf.body.winnerTicket.status, 'WON');

    // Reopen rf_zbixo_2026_open if running against real PG so seed stays OPEN for subsequent runs
    await dataStore.pgQuery(
      `UPDATE public.rifas SET status = 'OPEN', winning_quota = NULL WHERE raffle_id = 'rf_zbixo_2026_open'`
    );
    await dataStore.pgQuery(
      `DELETE FROM public.rifa_tickets WHERE raffle_id = 'rf_zbixo_2026_open' AND user_id = $1`,
      [u1.id]
    );

    // === 3. RASPADINHA ===
    const scInit = await request(server, 'POST', '/api/v1/app/scratch/player', {}, tok1);
    assert.equal(scInit.status, 200);
    assert.equal(scInit.body.quantity, 0);

    // Cannot bet with 0 tickets
    const scEmpty = await request(server, 'POST', '/api/v1/app/scratch/bet', {}, tok1);
    assert.equal(scEmpty.status, 400);

    const scBuy = await request(server, 'POST', '/api/v1/app/scratch/purchase', { quantity: 2 }, tok1);
    assert.equal(scBuy.status, 200);
    assert.equal(scBuy.body.quantity, 2);

    const scPlay = await request(server, 'POST', '/api/v1/app/scratch/bet', {}, tok1);
    assert.equal(scPlay.status, 200);
    assert.equal(scPlay.body.grid.length, 9);
    assert.equal(scPlay.body.quantity, 1);

    // === 4. ROLETINHA ===
    const rolRes = await request(server, 'POST', '/api/v1/app/roulette/bet', { value: 2, type: 'PAR' }, tok1);
    assert.equal(rolRes.status, 200);
    assert.ok(rolRes.body.number >= 0 && rolRes.body.number <= 24);
    assert.ok(rolRes.body.animal);
    assert.ok(['PAR', 'IMPAR', 'ZEBRA'].includes(rolRes.body.parity));
    assert.equal(typeof rolRes.body.win, 'boolean');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
