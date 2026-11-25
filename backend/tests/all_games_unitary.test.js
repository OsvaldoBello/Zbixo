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
          Connection: 'close',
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

async function setupPlayer(saldo = 500) {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({
    id: 'usr_all_games_unit',
    cpf: '77788899900',
    nome: 'Jogador Unitary',
    saldo,
    saldo_premio: 0,
    saldo_bonus: 0
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { user, token, server, today: new Date().toISOString().slice(0, 10) };
}

test('1. Loterias (Jogo do Bicho): aposta -> resultado -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'loterias',
      descricao: 'MILHAR - 1 PRÊMIO',
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_ptrio_14',
      horarioNome: 'LT PT RIO 14HS',
      dataSorteio: today,
      modalidade: 'milhar',
      colocacao: '1_premio',
      palpites: ['4512'],
      valor: 2
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'rio_federal',
      horarioCodigo: 'lt_ptrio_14',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const resList = await request(server, 'GET', `/api/resultados?data=${today}&loteria=rio_federal`, undefined, token);
    assert.equal(resList.status, 200);
    const draw = resList.body.resultados.find((r) => r.horario_codigo === 'lt_ptrio_14');
    assert.ok(draw && String(draw.numero_ganhador).includes('4512'));
    assert.equal(draw.premios.length, 10);

    const prem = await request(server, 'GET', `/api/v1/app/relatorios/premiadas?data=${today}`, undefined, token);
    assert.equal(prem.status, 200);
    assert.ok(prem.body.some((p) => String(p.numeroGanhador).includes('4512') && p.premio > 0));

    const pules = await request(server, 'GET', `/api/v1/app/relatorios/pules?data=${today}`, undefined, token);
    assert.equal(pules.status, 200);
    assert.ok(pules.body.some((p) => p.status === 'premiada' && String(p.numeroGanhador).includes('4512')));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('2. Federal: aposta -> resultado -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'federal',
      descricao: 'GRUPO - 1 PRÊMIO',
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_fed_19',
      horarioNome: 'FEDERAL 19HS',
      dataSorteio: today,
      modalidade: 'grupo',
      colocacao: '1_premio',
      palpites: ['01'],
      valor: 5
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'rio_federal',
      horarioCodigo: 'lt_fed_19',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const apostas = await request(server, 'GET', '/api/apostas', undefined, token);
    const fedBet = apostas.body.find((a) => a.id === bet.body.aposta.id || a.horarioCodigo === 'lt_fed_19');
    assert.equal(fedBet.status, 'premiada');
    assert.ok(fedBet.numeroGanhador);
    assert.ok(fedBet.premio >= 90);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test('3. Quininha: aposta -> dezenas_sorteadas -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'quininha',
      descricao: 'QUININHA 13D · QUINA CEF',
      loteriaSlug: 'quininha',
      horarioCodigo: `quininha_${today}`,
      horarioNome: 'QUINA CEF (QUININHA)',
      dataSorteio: today,
      modalidade: 'quininha_13d',
      colocacao: '1premio',
      sorteExtra: true,
      palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13'],
      valor: 2
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'quininha',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const resList = await request(server, 'GET', `/api/resultados?data=${today}&loteria=quininha`, undefined, token);
    assert.equal(resList.status, 200);
    const qDraw = resList.body.resultados[0];
    assert.ok(Array.isArray(qDraw.dezenas_sorteadas) && qDraw.dezenas_sorteadas.length === 5);

    const prem = await request(server, 'GET', `/api/v1/app/relatorios/premiadas?data=${today}`, undefined, token);
    assert.ok(prem.body.some((p) => p.tipo === 'quininha' && p.numeroGanhador));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('4. Seninha: aposta -> dezenas_sorteadas -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'seninha',
      descricao: 'SENINHA 14D · MEGA-SENA CEF',
      loteriaSlug: 'seninha',
      horarioCodigo: `megasena_cef_${today}`,
      horarioNome: 'MEGA-SENA CEF (SENINHA)',
      dataSorteio: today,
      modalidade: 'seninha_14d',
      colocacao: '1premio',
      sorteExtra: true,
      palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13-14'],
      valor: 2
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'seninha',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const resList = await request(server, 'GET', `/api/resultados?data=${today}&loteria=seninha`, undefined, token);
    const sDraw = resList.body.resultados[0];
    assert.ok(Array.isArray(sDraw.dezenas_sorteadas) && sDraw.dezenas_sorteadas.length === 6);

    const apostas = await request(server, 'GET', '/api/apostas', undefined, token);
    const sBet = apostas.body.find((a) => a.tipo === 'seninha');
    assert.equal(sBet.status, 'premiada');
    assert.ok(sBet.numeroGanhador);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('5. Lotinha: aposta -> dezenas_sorteadas -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'lotinha',
      descricao: 'LOTINHA 16D - 1 PRÊMIO',
      loteriaSlug: 'lotinha',
      horarioCodigo: `lotofacil_${today}`,
      horarioNome: 'LOTOFÁCIL CEF (LOTINHA)',
      dataSorteio: today,
      modalidade: 'lotinha_16d',
      colocacao: '1premio',
      palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13-14-15-16'],
      valor: 2
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'lotinha',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const resList = await request(server, 'GET', `/api/resultados?data=${today}&loteria=lotinha`, undefined, token);
    const lDraw = resList.body.resultados[0];
    assert.ok(Array.isArray(lDraw.dezenas_sorteadas) && lDraw.dezenas_sorteadas.length === 15);

    const apostas = await request(server, 'GET', '/api/apostas', undefined, token);
    const lBet = apostas.body.find((a) => a.tipo === 'lotinha');
    assert.equal(lBet.status, 'premiada');
    assert.ok(lBet.numeroGanhador);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('6. Uruguaia: aposta -> resultado -> divulgação -> prêmio', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const bet = await request(server, 'POST', '/api/apostas', {
      tipo: 'uruguaia',
      descricao: 'URUGUAIA · Milhar - 1 PRÊMIO',
      loteriaSlug: 'uruguaia',
      horarioCodigo: 'uruguaia',
      horarioNome: 'QUINIELA URUGUAY',
      dataSorteio: today,
      modalidade: 'milhar',
      colocacao: '1_premio',
      palpites: ['7890'],
      valor: 2
    }, token);
    assert.equal(bet.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'uruguaia',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const resList = await request(server, 'GET', `/api/resultados?data=${today}&loteria=uruguaia`, undefined, token);
    assert.ok(resList.body.resultados.some((r) => String(r.numero_ganhador).includes('7890')));

    const apostas = await request(server, 'GET', '/api/apostas', undefined, token);
    const uBet = apostas.body.find((a) => a.tipo === 'uruguaia');
    assert.equal(uBet.status, 'premiada');
    assert.ok(String(uBet.numeroGanhador).includes('7890'));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('7. Fazendinha: compra -> apuração -> winningNumber & relatório', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const farms = await request(server, 'GET', `/api/v1/app/farms/${today}`, undefined, token);
    const grupoPool = farms.body.find((f) => f.type === 'GRUPO');
    assert.ok(grupoPool);

    const buy = await request(server, 'POST', '/api/v1/app/farm', {
      idFarm: grupoPool.idFarm,
      executionAt: today,
      palpites: ['06']
    }, token);
    assert.equal(buy.status, 201);

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const relFaz = await request(server, 'GET', `/api/v1/app/relatorios/fazendinha?data=${today}`, undefined, token);
    assert.equal(relFaz.status, 200);
    assert.equal(relFaz.body[0].status, 'premiada');
    assert.ok(relFaz.body[0].numeroGanhador);
    assert.ok(relFaz.body[0].premioGanho > 0);

    const prem = await request(server, 'GET', `/api/v1/app/relatorios/premiadas?data=${today}`, undefined, token);
    assert.ok(prem.body.some((p) => p.tipo === 'fazendinha' && p.numeroGanhador));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('8. Rifinha: compra de cota -> sorteio -> winningQuota divulgada', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const buy = await request(server, 'POST', '/api/v1/app/raffles', {
      idRaffle: 'rf_zbixo_2026_open',
      quantity: 1
    }, token);
    assert.equal(buy.status, 201);
    const ticketNum = buy.body.tickets[0].ticketNumber;

    const draw = await request(server, 'POST', '/api/v1/app/raffles/rf_zbixo_2026_open/draw', {
      winningQuota: ticketNum
    }, token);
    assert.equal(draw.status, 200);
    assert.equal(draw.body.raffle.winningQuota, ticketNum);
    assert.ok(draw.body.winnerTicket);

    const list = await request(server, 'GET', '/api/v1/app/raffles', undefined, token);
    const closedRifa = list.body.content.find((r) => r.raffleId === 'rf_zbixo_2026_open');
    assert.equal(closedRifa.status, 'CLOSED');
    assert.equal(closedRifa.winningQuota, ticketNum);

    const relRifa = await request(server, 'GET', `/api/v1/app/relatorios/rifinha?data=${today}`, undefined, token);
    assert.equal(relRifa.status, 200);
    assert.equal(relRifa.body[0].status, 'WON');

    const prem = await request(server, 'GET', `/api/v1/app/relatorios/premiadas?data=${today}`, undefined, token);
    assert.ok(prem.body.some((p) => p.tipo === 'rifinha' && p.numeroGanhador));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('9. Raspadinha: compra -> raspagem -> grid/prêmio divulgados no relatório', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const pur = await request(server, 'POST', '/api/v1/app/scratch/purchase', { quantity: 1, unitPrice: 2 }, token);
    assert.equal(pur.status, 200);
    const play = await request(server, 'POST', '/api/v1/app/scratch/bet', { unitPrice: 2 }, token);
    assert.equal(play.status, 200);
    assert.equal(play.body.grid.length, 9);
    assert.equal(typeof play.body.win, 'boolean');

    const rel = await request(server, 'GET', `/api/v1/app/relatorios/raspadinha?data=${today}`, undefined, token);
    assert.equal(rel.status, 200);
    assert.equal(rel.body.length, 1);
    assert.equal(rel.body[0].grid.length, 9);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('10. Roletinha: aposta PAR e NUMERO -> resultado animal/número divulgados', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const r1 = await request(server, 'POST', '/api/v1/app/roulette/bet', { value: 5, type: 'PAR' }, token);
    assert.equal(r1.status, 200);
    assert.ok(typeof r1.body.number === 'number' && r1.body.animal);

    const r2 = await request(server, 'POST', '/api/v1/app/roulette/bet', { value: 2, type: 'NUMERO', chosenNumber: 17 }, token);
    assert.equal(r2.status, 200);
    assert.ok(typeof r2.body.number === 'number' && r2.body.animal);

    const rel = await request(server, 'GET', `/api/v1/app/relatorios/roletinha?data=${today}`, undefined, token);
    assert.equal(rel.status, 200);
    assert.equal(rel.body.length, 2);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('11. Cassino: game-launch -> play -> reels/payout divulgados no relatório', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const launch = await request(server, 'POST', '/api/v1/app/casino/game-launch', { gameCode: 'PGS_126' }, token);
    assert.equal(launch.status, 200);
    const play = await request(server, 'POST', '/api/v1/app/casino/play', {
      sessionId: launch.body.sessionId,
      gameCode: 'PGS_126',
      stake: 5
    }, token);
    assert.equal(play.status, 200);
    assert.equal(play.body.reels.length, 3);

    const rel = await request(server, 'GET', `/api/v1/app/relatorios/cassino?data=${today}`, undefined, token);
    assert.equal(rel.status, 200);
    assert.equal(rel.body.length, 1);
    assert.equal(rel.body[0].reels.length, 3);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('12. Showball Bingo & Sportsbook: jogada -> apuração -> resultado divulgado', async () => {
  const { token, server, today } = await setupPlayer();
  try {
    const sb = await request(server, 'POST', '/api/v1/app/showball/play', { stake: 5 }, token);
    assert.equal(sb.status, 200);
    assert.equal(sb.body.card.length, 15);
    assert.equal(sb.body.drawnBalls.length, 30);

    const relSb = await request(server, 'GET', `/api/v1/app/relatorios/showball?data=${today}`, undefined, token);
    assert.equal(relSb.status, 200);
    assert.equal(relSb.body.length, 1);

    const evts = await request(server, 'GET', '/api/v1/app/sports/events', undefined, token);
    assert.equal(evts.status, 200);
    const eventsList = Array.isArray(evts.body) ? evts.body : (evts.body?.events || []);
    const evtId = eventsList[0].id;

    const betSp = await request(server, 'POST', '/api/v1/app/sports/bet', { eventId: evtId, pick: 'HOME', stake: 10 }, token);
    assert.equal(betSp.status, 201);
    assert.equal(betSp.body.status, 'OPEN');

    const cycle = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycle.status, 200);
    assert.ok(cycle.body.winners >= 1);

    const relSp = await request(server, 'GET', `/api/v1/app/relatorios/esportes?data=${today}`, undefined, token);
    assert.equal(relSp.status, 200);
    assert.equal(relSp.body[0].status, 'WON');
    assert.ok(relSp.body[0].numeroGanhador);
    assert.ok(relSp.body[0].payout > 0);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
