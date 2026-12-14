const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('../src/services/node_modules/jsonwebtoken');

const app = require('../src/services/server');
const pool = require('../src/db');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

async function getJson(path) {
  const res = await fetch(`${baseUrl}${path}`);
  const body = await res.json();
  return { status: res.status, body };
}

async function postJson(path, data, headers = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  return { status: res.status, body };
}

test('GET /api/health responds ok', async () => {
  const { status, body } = await getJson('/api/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
});

test('GET /api/jogos/payment-table returns all 5 categories and effective odds', async () => {
  const { status, body } = await getJson('/api/jogos/payment-table');
  assert.equal(status, 200);
  assert.ok(body.categorias);
  for (const cat of ['loterias', 'quininha', 'seninha', 'lotinha', 'fazendinha']) {
    assert.ok(Array.isArray(body.categorias[cat]), `Missing category ${cat}`);
    assert.ok(body.categorias[cat].length > 0, `Empty category ${cat}`);
  }
  const milhar = body.categorias.loterias.find((m) => m.slug === 'milhar');
  assert.ok(milhar, 'milhar modality missing');
  assert.equal(milhar.multiplicador, 8000);
  const p15 = milhar.colocacoes.find((c) => c.slug === '1_5premio');
  assert.ok(p15, '1_5premio placement missing on milhar');
  assert.equal(p15.cotacao, 1600);
});

test('GET /api/jogos/rules returns digit length, pick limits, range and inversion flags', async () => {
  const { status, body } = await getJson('/api/jogos/rules');
  assert.equal(status, 200);
  assert.ok(body.rules);
  assert.equal(body.rules.milhar.digitosPorPalpite, 4);
  assert.equal(body.rules.milhar_inv.aceitaInvertida, true);
  assert.equal(body.rules.duque_gp.qtdPalpitesMin, 2);
  assert.equal(body.rules.duque_gp.numeroMax, 25);
  assert.equal(body.rules.quininha_13d.qtdPalpitesMin, 13);
  assert.equal(body.rules.quininha_13d.numeroMax, 80);
  assert.equal(body.rules.seninha_14d.qtdPalpitesMin, 14);
  assert.equal(body.rules.seninha_14d.numeroMax, 60);
  assert.equal(body.rules.lotinha_16d.qtdPalpitesMin, 16);
  assert.equal(body.rules.lotinha_16d.numeroMax, 25);
});

test('GET /api/jogos/limits returns min/max bet and payout limits with filtering', async () => {
  const { status, body } = await getJson('/api/jogos/limits?modalidade=milhar&colocacao=1premio');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.items));
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].modalidade, 'milhar');
  assert.equal(body.items[0].colocacao, '1premio');
  assert.ok(body.items[0].valorMinimo > 0);
  assert.ok(body.items[0].limiteAposta > 0);
  assert.ok(body.items[0].premioMaximo > 0);
  assert.ok(body.limits?.porModalidade?.milhar);
});

test('GET /api/jogos/loterias returns active lotteries and schedules for future date', async () => {
  const { status, body } = await getJson('/api/jogos/loterias?data=2026-12-30');
  assert.equal(status, 200);
  assert.equal(body.data, '2026-12-30');
  assert.ok(Array.isArray(body.loterias) && body.loterias.length >= 5);
  assert.ok(Array.isArray(body.horarios) && body.horarios.length > 0);
  assert.ok(body.horarios.every((h) => h.codigo && h.horaSorteio && h.horaFechamento));
});

test('POST /api/apostas/check-bet calculates cada and todos modes accurately', async () => {
  const resCada = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar',
    colocacao: '1premio',
    palpites: ['1234', '5678'],
    valor: 5,
    modo: 'cada'
  });
  assert.equal(resCada.status, 200);
  assert.equal(resCada.body.valid, true);
  assert.equal(resCada.body.qtdPalpites, 2);
  assert.equal(resCada.body.valorTotal, 10);
  assert.equal(resCada.body.valorPorPalpite, 5);
  assert.equal(resCada.body.multiplicador, 8000);
  assert.equal(resCada.body.fatorColocacao, 1);
  assert.equal(resCada.body.cotacaoEfetiva, 8000);
  assert.equal(resCada.body.premioEstimado, 40000);
  assert.ok(resCada.body.regrasArredondamento);

  const resTodos = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar',
    colocacao: '1premio',
    palpites: ['1234', '5678', '9012'],
    valor: 10,
    modo: 'todos'
  });
  assert.equal(resTodos.status, 200);
  assert.equal(resTodos.body.qtdPalpites, 3);
  assert.equal(resTodos.body.valorTotal, 10);
  assert.equal(resTodos.body.valorPorPalpite, 3.33);
  assert.equal(resTodos.body.premioEstimado, 26640);
});

test('POST /api/apostas/check-bet handles inverted, multi-pick and special modalities', async () => {
  const inv = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar_inv',
    colocacao: '1premio',
    palpites: ['1234'],
    valor: 24,
    modo: 'cada'
  });
  assert.equal(inv.status, 200);
  assert.equal(inv.body.combinacoes, 24);
  assert.equal(inv.body.cotacaoEfetiva, 333.33);

  const duque = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'duque_gp',
    colocacao: '1_5premio',
    palpites: ['01 02'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(duque.status, 200);
  assert.equal(duque.body.cotacaoEfetiva, 36);
  assert.equal(duque.body.premioEstimado, 360);

  const quininha = await postJson('/api/apostas/check-bet', {
    tipo: 'quininha',
    modalidade: 'quininha_13d',
    colocacao: '1premio',
    palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(quininha.status, 200);
  assert.equal(quininha.body.qtdPalpites, 1);
  assert.equal(quininha.body.premioEstimado, 50000);

  const fazendinha = await postJson('/api/apostas/check-bet', {
    tipo: 'fazendinha',
    modalidade: 'grupo',
    palpites: ['05', '12'],
    valor: 2,
    modo: 'cada'
  });
  assert.equal(fazendinha.status, 200);
  assert.equal(fazendinha.body.modalidade, 'fazendinha_grupo');
  assert.equal(fazendinha.body.valorTotal, 4);
  assert.equal(fazendinha.body.premioEstimado, 42);

  const milharInv5 = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar_inv',
    colocacao: '1premio',
    palpites: ['12345'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(milharInv5.status, 200);
  assert.equal(milharInv5.body.combinacoes, 120);

  const centenaInv4 = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'centena_inv',
    colocacao: '1premio',
    palpites: ['1234'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(centenaInv4.status, 200);
  assert.equal(centenaInv4.body.combinacoes, 24);
});

test('POST /api/apostas/check-bet rejects invalid digits, ranges, duplicates, and limit violations', async () => {
  const badDigits = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar',
    colocacao: '1premio',
    palpites: ['123'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(badDigits.status, 400);
  assert.equal(badDigits.body.valid, false);

  const badRange = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'grupo',
    colocacao: '1premio',
    palpites: ['26'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(badRange.status, 400);

  const dupPick = await postJson('/api/apostas/check-bet', {
    tipo: 'quininha',
    modalidade: 'quininha_13d',
    colocacao: '1premio',
    palpites: ['01-01-03-04-05-06-07-08-09-10-11-12-13'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(dupPick.status, 400);

  const overLimit = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'milhar',
    colocacao: '1premio',
    palpites: ['1234'],
    valor: 5000,
    modo: 'cada'
  });
  assert.equal(overLimit.status, 400);

  const repeatGuardCentena = await postJson('/api/apostas/check-bet', {
    tipo: 'loterias',
    modalidade: 'centena_inv',
    colocacao: '1premio',
    palpites: ['1111'],
    valor: 10,
    modo: 'cada'
  });
  assert.equal(repeatGuardCentena.status, 400);
});

test('POST /api/apostas persists validated bet transactionally and checks balance', async (t) => {
  const secret = process.env.JWT_SECRET || 'zbixo_secret_troque_isso_em_producao_2026';
  const token = jwt.sign({ id: 'user-uuid-1', cpf: '12345678901' }, secret);

  const executedQueries = [];
  const origConnect = pool.connect.bind(pool);
  t.after(() => {
    pool.connect = origConnect;
  });

  let mockSaldo = 100.0;
  pool.connect = async () => ({
    query: async (sql, params) => {
      executedQueries.push({ sql, params });
      if (sql.includes('SELECT saldo FROM users')) {
        return { rows: [{ saldo: mockSaldo.toFixed(2) }] };
      }
      if (sql.includes('information_schema.columns')) {
        return {
          rows: [
            { table_name: 'apostas', column_name: 'data_sorteio' },
            { table_name: 'apostas', column_name: 'loteria_slug' },
            { table_name: 'apostas', column_name: 'horario_codigo' },
            { table_name: 'apostas', column_name: 'modo_valor' }
          ]
        };
      }
      if (sql.includes('INSERT INTO apostas')) {
        return {
          rows: [{
            id: 'aposta-uuid-1',
            codigo: params[0],
            user_id: params[1],
            valor: params[7],
            status: 'ativa'
          }]
        };
      }
      return { rows: [] };
    },
    release: () => {}
  });

  const okRes = await postJson(
    '/api/apostas',
    {
      tipo: 'loterias',
      modalidade: 'centena',
      colocacao: '1premio',
      palpites: ['123', '456'],
      valor: 10,
      modo: 'cada',
      data: '2026-12-30',
      loteria: 'nacional',
      horario: 'lt_nacional_21'
    },
    { Authorization: `Bearer ${token}` }
  );

  assert.equal(okRes.status, 201);
  assert.equal(okRes.body.ok, true);
  assert.equal(okRes.body.checkBet.valorTotal, 20);
  assert.ok(executedQueries.some((q) => q.sql === 'BEGIN'));
  assert.ok(executedQueries.some((q) => q.sql.includes('FOR UPDATE')));
  assert.ok(executedQueries.some((q) => q.sql === 'COMMIT'));

  // Insufficient funds triggers ROLLBACK and 400
  mockSaldo = 5.0;
  executedQueries.length = 0;
  const lowSaldo = await postJson(
    '/api/apostas',
    {
      tipo: 'loterias',
      modalidade: 'centena',
      colocacao: '1premio',
      palpites: ['123'],
      valor: 10,
      modo: 'cada'
    },
    { Authorization: `Bearer ${token}` }
  );
  assert.equal(lowSaldo.status, 400);
  assert.equal(lowSaldo.body.error, 'Saldo insuficiente.');
  assert.ok(executedQueries.some((q) => q.sql === 'ROLLBACK'));
});

test('GET /api/resultados supports optional data and loteria filters', async () => {
  const all = await getJson('/api/resultados');
  assert.equal(all.status, 200);
  assert.ok(Array.isArray(all.body.resultados));
  assert.ok(all.body.resultados.length > 0);

  const filtered = await getJson('/api/resultados?data=2026-11-16&loteria=nacional');
  assert.equal(filtered.status, 200);
  assert.ok(Array.isArray(filtered.body.resultados));
  assert.ok(filtered.body.resultados.every((r) => r.loteria === 'nacional'));

  const badDate = await getJson('/api/resultados?data=not-a-date');
  assert.equal(badDate.status, 400);
});

test('Live MegaBixo catalog includes all 14 lotteries, live cotations, and Sorte Extra tables', async () => {
  const pt = await getJson('/api/jogos/payment-table');
  assert.equal(pt.status, 200);
  const loteriasMods = pt.body.categorias.loterias;
  const milharBrinde = loteriasMods.find((m) => m.slug === 'milhar_brinde');
  const quinaGp = loteriasMods.find((m) => m.slug === 'quina_gp');
  const senaGp = loteriasMods.find((m) => m.slug === 'sena_gp');
  assert.equal(milharBrinde?.multiplicador, 1000);
  assert.equal(quinaGp?.multiplicador, 5000);
  assert.equal(senaGp?.multiplicador, 5000);

  const qui13 = pt.body.categorias.quininha.find((m) => m.slug === 'quininha_13d');
  assert.deepEqual(qui13?.regras?.special, [
    { hunts: 3, value: 20 },
    { hunts: 4, value: 300 },
    { hunts: 5, value: 4000 }
  ]);
  const sen14 = pt.body.categorias.seninha.find((m) => m.slug === 'seninha_14d');
  assert.deepEqual(sen14?.regras?.special, [
    { hunts: 4, value: 12 },
    { hunts: 5, value: 130 },
    { hunts: 6, value: 2500 }
  ]);

  const lotRes = await getJson('/api/jogos/loterias?data=2026-12-30');
  assert.equal(lotRes.status, 200);
  assert.equal(lotRes.body.loterias.length, 14);
  for (const slug of ['rio_federal', 'nacional', 'zbixo_24h', 'look', 'lotep', 'bahia', 'lotece', 'sp', 'sorte', 'mg', 'boasorte', 'capital', 'zbixo_prime', 'zbixo_turbo']) {
    assert.ok(lotRes.body.loterias.some((l) => l.slug === slug), `Missing lottery ${slug}`);
  }
});

test('GET /api/jogos/loterias?category=FEDERAL returns Wednesday and Sunday Federal draws', async () => {
  const wed = await getJson('/api/jogos/loterias?category=FEDERAL&data=2026-12-30');
  assert.equal(wed.status, 200);
  assert.equal(wed.body.category, 'FEDERAL');
  assert.deepEqual(wed.body.diasPermitidos, [0, 3]);
  assert.ok(Array.isArray(wed.body.datasDisponiveis) && wed.body.datasDisponiveis.length > 0);
  assert.ok(wed.body.horarios.length >= 4);
  assert.ok(wed.body.horarios.every((h) => h.isFederal));

  const sun = await getJson('/api/jogos/loterias?category=FEDERAL&data=2027-01-03');
  assert.equal(sun.status, 200);
  assert.ok(sun.body.horarios.length >= 4);

  const tue = await getJson('/api/jogos/loterias?category=FEDERAL&data=2026-12-29');
  assert.equal(tue.status, 200);
  assert.equal(tue.body.horarios.length, 0);
});

test('POST /api/jogos/simulator mirrors MegaBixo /simulator contract', async () => {
  const sim = await postJson('/api/jogos/simulator', {
    amount: 5,
    name: 'MILHAR',
    colocation: '1 PRÊMIO'
  });
  assert.equal(sim.status, 200);
  assert.equal(sim.body.cotation, 8000);
  assert.equal(sim.body.award, 40000);

  const brinde = await postJson('/api/jogos/simulator', {
    amount: 2,
    name: 'MBRINDE',
    colocation: '1 PRÊMIO'
  });
  assert.equal(brinde.status, 200);
  assert.equal(brinde.body.cotation, 1000);
  assert.equal(brinde.body.award, 2000);

  const bad = await postJson('/api/jogos/simulator', {
    amount: 0,
    name: 'MILHAR',
    colocation: '1 PRÊMIO'
  });
  assert.equal(bad.status, 400);
});

test('GET & POST /api/jogos/atrasados return 14 lotteries and 25 overdue animals', async () => {
  const getRes = await getJson('/api/jogos/atrasados');
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.loterias.length, 14);
  assert.equal(getRes.body.animals.length, 25);
  assert.ok(getRes.body.animals[0].days >= getRes.body.animals[24].days);

  const postRes = await postJson('/api/jogos/atrasados', {
    idLottery: 2,
    colocation: 3
  });
  assert.equal(postRes.status, 200);
  assert.equal(postRes.body.loteria.slug, 'nacional');
  assert.equal(postRes.body.colocation, 3);
  assert.equal(postRes.body.animals.length, 25);

  const badCol = await postJson('/api/jogos/atrasados', { idLottery: 1, colocation: 9 });
  assert.equal(badCol.status, 400);
});

test('GET /api/jogos/horoscopo/:sign returns lucky numbers and bicho', async () => {
  const aries = await getJson('/api/jogos/horoscopo/aries');
  assert.equal(aries.status, 200);
  assert.equal(aries.body.sign, 'aries');
  assert.equal(aries.body.bicho, 'Cachorro');
  assert.equal(aries.body.grupo, '05');
  assert.equal(aries.body.dezena.length, 2);
  assert.equal(aries.body.centena.length, 3);
  assert.equal(aries.body.milhar.length, 4);
  assert.ok(aries.body.description);

  const notFound = await getJson('/api/jogos/horoscopo/inexistente');
  assert.equal(notFound.status, 404);
});

test('GET /api/jogos/fazendinha returns GRUPO R$21, DEZENA R$82, CENTENA R$820 pools', async () => {
  const res = await getJson('/api/jogos/fazendinha?data=2026-11-17');
  assert.equal(res.status, 200);
  assert.equal(res.body.data, '2026-11-17');
  assert.equal(res.body.pools.length, 3);
  const grupo = res.body.pools.find((p) => p.type === 'GRUPO');
  const dezena = res.body.pools.find((p) => p.type === 'DEZENA');
  const centena = res.body.pools.find((p) => p.type === 'CENTENA');
  assert.equal(grupo?.award, 21);
  assert.equal(dezena?.award, 82);
  assert.equal(centena?.award, 820);

  const badDate = await getJson('/api/jogos/fazendinha?data=invalida');
  assert.equal(badDate.status, 400);
});

test('POST /api/apostas/check-bet Sorte Extra & POST /api/apostas/mass-simulator', async () => {
  const seQui = await postJson('/api/apostas/check-bet', {
    tipo: 'quininha',
    modalidade: 'quininha_13d',
    colocacao: '1premio',
    palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13'],
    valor: 2,
    modo: 'cada',
    sorteExtra: true
  });
  assert.equal(seQui.status, 200);
  assert.equal(seQui.body.sorteExtra, true);
  assert.equal(seQui.body.cotacaoEfetiva, 4000);
  assert.equal(seQui.body.premioEstimado, 8000);

  const mass = await postJson('/api/apostas/mass-simulator', {
    items: [
      { id: '1', amount: 2, name: 'MILHAR', colocation: '1 PRÊMIO', hungs: ['1234'] },
      { id: '2', amount: 5, name: 'GRUPO', colocation: '1 PRÊMIO', hungs: ['05'] }
    ]
  });
  assert.equal(mass.status, 200);
  assert.equal(mass.body.ok, true);
  assert.equal(mass.body.items.length, 2);
  assert.equal(mass.body.items[0].award, 16000);
  assert.equal(mass.body.items[1].award, 100);
  assert.equal(mass.body.totalAmount, 7);
});
