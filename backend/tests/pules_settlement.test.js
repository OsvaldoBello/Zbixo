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

test('Pules (/pule, /pule-out, /pules/cancel), random-prize & automatic draw settlement', async () => {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({
    nome: 'Jogador Pule',
    cpf: '44455566677',
    saldo: 100,
    saldo_premio: 0,
    saldo_bonus: 0
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Place Loterias pule via POST /api/v1/app/pule
    const puleRes = await request(server, 'POST', '/api/v1/app/pule', {
      executionDate: today,
      lotteries: [{ idLottery: 'rio', idLotteryHour: 'rio_14', title: 'LT PT RIO 14HS' }],
      predictions: [{ type: 'unit', price: 2, idModality: 'milhar', colocation: '1_premio', prediction: ['1234'] }]
    }, token);
    assert.equal(puleRes.status, 201);
    assert.ok(puleRes.body.idPule);
    assert.ok(puleRes.body.codigoPule);
    assert.equal(puleRes.body.canCancel, true);
    assert.equal(Number(puleRes.body.totalAmount), 2);

    let uState = await dataStore.findUserById(user.id);
    assert.equal(Number(uState.saldo), 98);

    // 2. List pules & get detail
    const listRes = await request(server, 'GET', `/api/v1/app/pules?data=${today}`, undefined, token);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.length, 1);

    const detRes = await request(server, 'GET', `/api/v1/app/pules/${puleRes.body.idPule}`, undefined, token);
    assert.equal(detRes.status, 200);
    assert.equal(detRes.body.idPule, puleRes.body.idPule);

    // 3. Cancel pule & verify atomic refund + double-cancel rejection
    const cancelRes = await request(server, 'POST', '/api/v1/app/pules/cancel', {
      idPule: puleRes.body.idPule,
      idPuleLottery: puleRes.body.lotteries[0].idPuleLottery
    }, token);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.canceled, true);

    uState = await dataStore.findUserById(user.id);
    assert.equal(Number(uState.saldo), 100);

    const cancelAgain = await request(server, 'POST', '/api/v1/app/pules/cancel', {
      idPule: puleRes.body.idPule,
      idPuleLottery: puleRes.body.lotteries[0].idPuleLottery
    }, token);
    assert.equal(cancelAgain.status, 400);

    // 4. Place winning Milhar bet and CEF Sorte Extra pule-out, then publish result to trigger settlement
    const puleWin = await request(server, 'POST', '/api/v1/app/pule', {
      executionDate: today,
      lotteries: [{ idLottery: 'rio', idLotteryHour: 'rio_18', title: 'LT PT RIO 18HS' }],
      predictions: [{ type: 'unit', price: 1, idModality: 'milhar', colocation: '1_premio', prediction: ['4567'] }]
    }, token);
    assert.equal(puleWin.status, 201);

    const puleCef = await request(server, 'POST', '/api/v1/app/pule-out', {
      executions: [today],
      lottery: { idLottery: 'quininha', idLotteryHour: 'qui_20', title: 'QUININHA' },
      predictions: [{ type: 'unit', price: 2, idModality: 'quininha_13', colocation: '3_acertos', prediction: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13'] }],
      isLucky: true
    }, token);
    assert.equal(puleCef.status, 201);
    assert.equal(puleCef.body.isLucky, true);

    // 5. Publish draw result -> auto-settlement credits PREMIO (4567 -> Milhar 8000x * R$1 = R$8000)
    const drawRes = await request(server, 'POST', '/api/resultados', {
      loteria: 'rio',
      horarioCodigo: 'rio_18',
      data: today,
      hora: '18:00',
      premios: ['4567', '2222', '3333', '4444', '5555']
    }, token);
    assert.equal(drawRes.status, 201);
    assert.ok(drawRes.body.settlement.winners >= 1);
    assert.ok(drawRes.body.settlement.totalAwarded >= 8000);

    uState = await dataStore.findUserById(user.id);
    assert.ok(Number(uState.saldo_premio) >= 8000);

    // 6. GET /random-prize
    const rpRes = await request(server, 'GET', '/api/v1/app/random-prize');
    assert.equal(rpRes.status, 200);
    assert.ok(rpRes.body.winner);
    assert.ok(rpRes.body.prize > 0);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('Pules detail, cancellation & draw settlement survive process restart (memory reset) via PostgreSQL layer', async (t) => {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({
    nome: 'Jogador PG Restart',
    cpf: '44455566688',
    saldo: 100,
    saldo_premio: 0,
    saldo_bonus: 0
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    const today = new Date().toISOString().slice(0, 10);

    // Create two pules before simulated restart
    const puleToCancel = await request(server, 'POST', '/api/v1/app/pule', {
      executionDate: today,
      lotteries: [{ idLottery: 'rio', idLotteryHour: 'rio_14', title: 'LT PT RIO 14HS' }],
      predictions: [{ type: 'unit', price: 2, idModality: 'milhar', colocation: '1_premio', prediction: ['1111'] }]
    }, token);
    assert.equal(puleToCancel.status, 201);

    const puleToWin = await request(server, 'POST', '/api/v1/app/pule', {
      executionDate: today,
      lotteries: [{ idLottery: 'rio', idLotteryHour: 'rio_21', title: 'LT PT RIO 21HS' }],
      predictions: [{ type: 'unit', price: 1, idModality: 'milhar', colocation: '1_premio', prediction: ['8888'] }]
    }, token);
    assert.equal(puleToWin.status, 201);

    // If running with real PG (ZBIXO_TEST_PG=1), wipe in-memory pules to simulate process restart
    if (dataStore.isPgActive() && !dataStore.isPoolPatched()) {
      dataStore.getMemoryStore().apostas = [];
    }

    // 1. Detail lookup after restart
    const detRes = await request(server, 'GET', `/api/v1/app/pules/${puleToCancel.body.idPule}`, undefined, token);
    assert.equal(detRes.status, 200);
    assert.equal(detRes.body.idPule, puleToCancel.body.idPule);

    // 2. Cancel pule after restart
    const cancelRes = await request(server, 'POST', '/api/v1/app/pules/cancel', {
      idPule: puleToCancel.body.idPule
    }, token);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.canceled, true);

    if (dataStore.isPgActive() && !dataStore.isPoolPatched()) {
      dataStore.getMemoryStore().apostas = [];
    }

    // 3. Settle winning pule after restart
    const drawRes = await request(server, 'POST', '/api/resultados', {
      loteria: 'rio',
      horarioCodigo: 'rio_21',
      data: today,
      hora: '21:00',
      premios: ['8888', '2222', '3333', '4444', '5555']
    }, token);
    assert.equal(drawRes.status, 201);
    assert.ok(drawRes.body.settlement.winners >= 1);
    assert.ok(drawRes.body.settlement.totalAwarded >= 8000);

    const detWin = await request(server, 'GET', `/api/v1/app/pules/${puleToWin.body.idPule}`, undefined, token);
    assert.equal(detWin.status, 200);
    assert.equal(detWin.body.status, 'premiada');
    assert.equal(Number(detWin.body.premio), 8000);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('POST /api/apostas + Quininha/Seninha/Lotinha + simular-ciclo + mirror resultados endpoints', async () => {
  dataStore.resetMemoryStore();
  const user = await dataStore.createTestUser({
    id: 'usr_periodic_suite',
    cpf: '55544433322',
    nome: 'Periodic Tester',
    saldo: 200,
    saldo_premio: 0,
    saldo_bonus: 0
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  try {
    const today = new Date().toISOString().slice(0, 10);

    // 1. Place bet via legacy frontend endpoint /api/apostas (milhar_inv + duque_gp)
    const legacyBet = await request(server, 'POST', '/api/apostas', {
      tipo: 'loterias',
      descricao: 'PT RIO 18HS · Milhar Invertida',
      loteria: 'rio_federal',
      horarioCodigo: 'pt_rio_18',
      horarioNome: 'PT RIO 18HS',
      dataSorteio: today,
      modalidade: 'milhar_inv',
      colocacao: '1_premio',
      palpites: ['1234'],
      valor: 4.0
    }, token);
    assert.equal(legacyBet.status, 201);
    assert.ok(legacyBet.body.codigo);

    // 2. Place Quininha (3 acertos com palpite 05-12-23-41-55) e Seninha + Lotinha
    const quininhaBet = await request(server, 'POST', '/api/v1/app/pule-out', {
      game: 'quininha',
      executionDate: today,
      predictions: [
        { idModality: 'quina_3_acertos', price: 2, prediction: ['05-12-23-41-55'], game: 'quininha' }
      ]
    }, token);
    assert.equal(quininhaBet.status, 201);

    const lotinhaBet = await request(server, 'POST', '/api/v1/app/pule-out', {
      game: 'lotinha',
      executionDate: today,
      predictions: [
        {
          idModality: 'lotinha_15',
          price: 1,
          prediction: ['01-02-03-04-05-06-07-08-09-10-11-12-13-14-15'],
          game: 'lotinha'
        }
      ]
    }, token);
    assert.equal(lotinhaBet.status, 201);

    // 3. Publish Rio 18hs draw with permutation 4321 (wins milhar_inv 1234) + explicit CEF dezenas
    const resRio = await request(server, 'POST', '/api/resultados', {
      loteria: 'rio_federal',
      horarioCodigo: 'pt_rio_18',
      data: today,
      hora: '18:00',
      premios: ['4321', '1122', '3344', '5566', '7788']
    }, token);
    assert.equal(resRio.status, 201);
    assert.ok(String(resRio.body.resultado.numero_ganhador).includes('4321'));
    assert.ok(resRio.body.settlement.winners >= 1);

    const resQuin = await request(server, 'POST', '/api/resultados', {
      loteria: 'quininha',
      horarioCodigo: 'quininha_20',
      data: today,
      hora: '20:00',
      dezenasSorteio: ['05', '12', '23', '60', '75'],
      premios: ['0512', '2360', '7505', '1223', '6075']
    }, token);
    assert.equal(resQuin.status, 201);
    assert.ok(resQuin.body.settlement.winners >= 1);

    const resLot = await request(server, 'POST', '/api/resultados', {
      loteria: 'lotinha',
      horarioCodigo: 'lotinha_20',
      data: today,
      hora: '20:00',
      dezenasSorteio: ['01','02','03','04','05','06','07','08','09','10','11','12','13','14','15'],
      premios: ['0102', '0304', '0506', '0708', '0910']
    }, token);
    assert.equal(resLot.status, 201);
    assert.ok(resLot.body.settlement.winners >= 1);

    // 4. Verify GET /api/apostas exposes numeroGanhador and premiada status
    const listApostas = await request(server, 'GET', '/api/apostas', undefined, token);
    assert.equal(listApostas.status, 200);
    const settledLegacy = listApostas.body.find((a) => a.id === legacyBet.body.id || a.codigo === legacyBet.body.codigo);
    assert.ok(settledLegacy);
    assert.equal(settledLegacy.status, 'premiada');
    assert.ok(String(settledLegacy.numeroGanhador).includes('4321'));
    assert.ok(Number(settledLegacy.premio) > 0);

    // 5. Place another active bet & trigger periodic auto-cycle + forcar_vitoria
    const betPending = await request(server, 'POST', '/api/apostas', {
      tipo: 'loterias',
      descricao: 'LOOK GOIAS 11HS · Milhar',
      loteria: 'look_goias',
      horarioCodigo: 'look_11',
      horarioNome: 'LOOK 11HS',
      dataSorteio: today,
      modalidade: 'milhar',
      colocacao: '1_premio',
      palpites: ['7719'],
      valor: 1.0
    }, token);
    assert.equal(betPending.status, 201);

    const cycleAuto = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      modo: 'auto'
    }, token);
    assert.equal(cycleAuto.status, 200);
    assert.equal(cycleAuto.body.ok, true);
    assert.ok(Array.isArray(cycleAuto.body.resultados));

    // Force win on a fresh bet using forcar_vitoria
    const betForce = await request(server, 'POST', '/api/apostas', {
      tipo: 'loterias',
      descricao: 'NACIONAL 17HS · Milhar',
      loteria: 'nacional',
      horarioCodigo: 'nac_17',
      horarioNome: 'NACIONAL 17HS',
      dataSorteio: today,
      modalidade: 'milhar',
      colocacao: '1_premio',
      palpites: ['6543'],
      valor: 1.0
    }, token);
    assert.equal(betForce.status, 201);

    const cycleForce = await request(server, 'POST', '/api/resultados/simular-ciclo', {
      data: today,
      loteria: 'nacional',
      horarioCodigo: 'nac_17',
      modo: 'forcar_vitoria'
    }, token);
    assert.equal(cycleForce.status, 200);
    assert.ok(cycleForce.body.winners >= 1);

    // 6. Verify MegaBixo mirror endpoints for resultados & premiadas
    const lotCategories = await request(server, 'GET', `/api/v1/app/resultados/LOTERIAS/${today}`, undefined, token);
    assert.equal(lotCategories.status, 200);
    assert.ok(Array.isArray(lotCategories.body));
    assert.ok(lotCategories.body.length > 0);
    assert.ok(Array.isArray(lotCategories.body[0].lotteries));

    const firstLottery = lotCategories.body[0].lotteries[0];
    const lotDetails = await request(server, 'POST', `/api/v1/app/resultados/lotteries?data=${today}`, {
      lotteries: [firstLottery.idLottery]
    }, token);
    assert.equal(lotDetails.status, 200);
    assert.ok(Array.isArray(lotDetails.body));
    assert.ok(lotDetails.body.length > 0);
    assert.ok(Array.isArray(lotDetails.body[0].extractions));
    assert.ok(lotDetails.body[0].data.numeroGanhador);

    const premiadasReport = await request(server, 'GET', `/api/v1/app/relatorios/premiadas?data=${today}`, undefined, token);
    assert.equal(premiadasReport.status, 200);
    assert.ok(Array.isArray(premiadasReport.body));
    assert.ok(
      premiadasReport.body.some(
        (p) =>
          String(p.numeroGanhador || '').includes('6543') ||
          (Array.isArray(p.values) && p.values.some((v) => String(v.winningNumber || '').includes('6543')))
      )
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
});
