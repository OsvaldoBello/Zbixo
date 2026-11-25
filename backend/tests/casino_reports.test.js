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

test('Cassino, Showball, Sportsbook & all 8 Relatorios + Dates/Jogos mirror', async () => {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({ nome: 'Cassino Player', cpf: '77788899900', saldo: 100 });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Casino Games list & launch/play/terminate
    const gamesRes = await request(server, 'GET', '/api/v1/app/casino/games');
    assert.equal(gamesRes.status, 200);
    assert.ok(gamesRes.body.games.some((g) => g.gameCode === 'TD_74'));

    const launchRes = await request(server, 'POST', '/api/v1/app/casino/game-launch', {
      gameCode: 'TD_74',
      platform: 'web',
      lobbyUrl: 'http://localhost:5173/cassino'
    }, token);
    assert.equal(launchRes.status, 200);
    assert.ok(launchRes.body.sessionId);
    assert.ok(launchRes.body.gameUrl);

    const playRes = await request(server, 'POST', '/api/v1/app/casino/play', {
      sessionId: launchRes.body.sessionId,
      gameCode: 'TD_74',
      stake: 2
    }, token);
    assert.equal(playRes.status, 200);
    assert.equal(playRes.body.round.stake, 2);
    assert.ok(Array.isArray(playRes.body.reels));

    const termRes = await request(server, 'POST', '/api/v1/app/casino/terminate', {
      sessionId: launchRes.body.sessionId
    }, token);
    assert.equal(termRes.status, 200);
    assert.equal(termRes.body.terminated, true);

    // 2. Showball launch + play
    const sbLaunch = await request(server, 'POST', '/api/v1/app/showball/game-launch', {}, token);
    assert.equal(sbLaunch.status, 200);
    assert.ok(sbLaunch.body.gameUrl);

    const sbPlay = await request(server, 'POST', '/api/v1/app/showball/play', { stake: 3 }, token);
    assert.equal(sbPlay.status, 200);
    assert.equal(sbPlay.body.drawnBalls.length, 30);

    // 3. Sportsbook launch + events + bet
    const spLaunch = await request(server, 'POST', '/api/v1/app/sports/game-launch', { live: true, language: 'pt' }, token);
    assert.equal(spLaunch.status, 200);
    assert.ok(spLaunch.body.iframeUrl);

    const eventsRes = await request(server, 'GET', '/api/v1/app/sports/events');
    assert.equal(eventsRes.status, 200);
    assert.ok(eventsRes.body.events.length >= 1);

    const spBet = await request(server, 'POST', '/api/v1/app/sports/bet', {
      eventId: eventsRes.body.events[0].id,
      pick: 'HOME',
      stake: 5
    }, token);
    assert.equal(spBet.status, 201);
    assert.ok(spBet.body.potentialReturn > 5);

    // 4. Generate scratch + roulette activity too, then verify all 8 reports
    await request(server, 'POST', '/api/v1/app/scratch/purchase', { quantity: 1 }, token);
    await request(server, 'POST', '/api/v1/app/scratch/bet', {}, token);
    await request(server, 'POST', '/api/v1/app/roulette/bet', { value: 2, type: 'PAR' }, token);

    const repSaldo = await request(server, 'GET', `/api/v1/app/relatorios/saldo?data=${today}`, undefined, token);
    assert.equal(repSaldo.status, 200);
    assert.equal(Number(repSaldo.body.cassino), 2);
    assert.equal(Number(repSaldo.body.showball), 3);
    assert.equal(Number(repSaldo.body.roleta), 2);

    for (const repPath of ['movimento', 'premiadas', 'raspadinha', 'roletinha', 'cassino', 'cassino/totais', 'showball']) {
      const rr = await request(server, 'GET', `/api/v1/app/relatorios/${repPath}?data=${today}`, undefined, token);
      assert.equal(rr.status, 200, `Expected 200 on /relatorios/${repPath}`);
    }

    // 5. Dates & Jogos mirror checks
    const betDates = await request(server, 'GET', '/api/v1/app/dates/bet/FEDERAL');
    assert.equal(betDates.status, 200);
    assert.ok(betDates.body.length >= 2);

    const repDates = await request(server, 'GET', '/api/v1/app/dates/report');
    assert.equal(repDates.status, 200);
    assert.ok(repDates.body.length >= 7);

    const simRes = await request(server, 'POST', '/api/v1/app/simulator', { amount: 1, name: 'MILHAR', colocation: '1 PRÊMIO' });
    assert.equal(simRes.status, 200);
    assert.equal(simRes.body.cotation, 8000);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
