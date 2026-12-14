process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../src/services/server');
const dataStore = require('../src/services/dataStore');
const { getJwtSecret } = require('../src/utils/jwtConfig');
const caixaApiService = require('../src/services/caixaApiService');
const bichoLiveService = require('../src/services/bichoLiveService');
const sportsLiveService = require('../src/services/sportsLiveService');
const realtimeSyncService = require('../src/services/realtimeSyncService');
const drawSchedulerService = require('../src/services/drawSchedulerService');

function makeJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

function makeHtmlResponse(html, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => html,
    json: async () => ({})
  };
}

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

test('caixaApiService parses Federal (6->4 digits), Quina, Mega-Sena, Lotofácil and handles 3-tier failover', async () => {
  caixaApiService.clearCaixaCache();

  const mockFetch = async (url) => {
    if (url.includes('servicebus2.caixa.gov.br/portaldeloterias/api/federal')) {
      return makeJsonResponse({
        numero: 6119,
        dataApuracao: '22/11/2026',
        numeroConcursoProximo: 6120,
        dataProximoConcurso: '25/11/2026',
        dezenasSorteadasOrdemSorteio: ['012071', '030739', '028497', '027443', '055503']
      });
    }
    if (url.includes('servicebus2.caixa.gov.br/portaldeloterias/api/quina')) {
      return makeJsonResponse({}, 500);
    }
    if (url.includes('api.guidi.dev.br/loteria/quina')) {
      return makeJsonResponse({
        numero: 7172,
        dataApuracao: '19/11/2026',
        numeroConcursoProximo: 7173,
        dataProximoConcurso: '29/11/2026',
        listaDezenas: ['48', '40', '04', '45', '11']
      });
    }
    if (url.includes('servicebus2.caixa.gov.br/portaldeloterias/api/megasena')) {
      throw new Error('timeout oficial');
    }
    if (url.includes('api.guidi.dev.br/loteria/megasena')) {
      return makeJsonResponse({}, 503);
    }
    if (url.includes('loteriascaixa-api.herokuapp.com/api/megasena')) {
      return makeJsonResponse({
        concurso: 2999,
        data: '24/11/2026',
        dezenas: ['14', '57', '47', '10', '27', '28']
      });
    }
    if (url.includes('servicebus2.caixa.gov.br/portaldeloterias/api/lotofacil')) {
      return makeJsonResponse({
        numero: 3500,
        dataApuracao: '24/11/2026',
        numeroConcursoProximo: 3501,
        dataProximoConcurso: '25/11/2026',
        listaDezenas: ['11', '05', '22', '23', '16', '07', '20', '14', '24', '17', '04', '03', '25', '01', '09']
      });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const all = await caixaApiService.fetchAllCaixaModalities({ forceRefresh: true, fetchImpl: mockFetch });
  assert.equal(all.items.length, 4);

  const fed = all.items.find((i) => i.modalidade === 'federal');
  assert.equal(fed.fonte, 'caixa_oficial');
  assert.deepEqual(fed.milhares, ['2071', '0739', '8497', '7443', '5503']);
  assert.equal(fed.dataApuracao, '2026-11-22');

  const qui = all.items.find((i) => i.modalidade === 'quina');
  assert.equal(qui.fonte, 'caixa_guidi');
  assert.deepEqual(qui.dezenas, ['04', '11', '40', '45', '48']);

  const mega = all.items.find((i) => i.modalidade === 'megasena');
  assert.equal(mega.fonte, 'caixa_mirror');
  assert.deepEqual(mega.dezenas, ['10', '14', '27', '28', '47', '57']);

  const lot = all.items.find((i) => i.modalidade === 'lotofacil');
  assert.equal(lot.dezenas.length, 15);
  assert.equal(lot.dezenas[0], '01');

  const upcoming = await caixaApiService.getUpcomingCefDraws('quininha', { fetchImpl: mockFetch });
  assert.equal(upcoming.source, 'caixa_guidi');
  assert.equal(upcoming.draws[0].concurso, 7173);
});

test('bichoLiveService parses Resultado Fácil (filtering Soma/Mult) and Deu no Poste Nacional/RJ', async () => {
  const rfHtmlRj = `
    <h3 class="g">Resultado do Jogo do Bicho RJ, 11:20, PTM</h3>
    <p>Resultado de hoje (25/11/2026)</p>
    <table><tbody>
      <tr><td>1º</td><td>9762</td><td>16</td><td>Leão</td></tr>
      <tr><td>2º</td><td>0799</td><td>25</td><td>Vaca</td></tr>
      <tr><td>3º</td><td>8875</td><td>19</td><td>Pavão</td></tr>
      <tr><td>4º</td><td>3907</td><td>02</td><td>Águia</td></tr>
      <tr><td>5º</td><td>2394</td><td>24</td><td>Veado</td></tr>
      <tr class="text-info"><td>6º · Soma</td><td>25737</td><td></td><td></td></tr>
      <tr class="text-info"><td>7º · Mult.</td><td>799</td><td></td><td></td></tr>
    </tbody></table>
  `;
  const rfItems = bichoLiveService.parseResultadoFacilHtml(rfHtmlRj, 'RJ', '2026-11-25');
  assert.equal(rfItems.length, 1);
  assert.equal(rfItems[0].loteria, 'rio_federal');
  assert.equal(rfItems[0].horarioCodigo, 'lt_ptrio_11');
  assert.deepEqual(rfItems[0].milhares, ['9762', '0799', '8875', '3907', '2394']);

  const rfHtmlGo = `
    <h3>Resultado do Jogo do Bicho LOOK - GOIÁS, 14h</h3><p>25/11/2026</p>
    <table><tbody>
      <tr><td>1º</td><td>1111</td></tr><tr><td>2º</td><td>2222</td></tr><tr><td>3º</td><td>3333</td></tr><tr><td>4º</td><td>4444</td></tr><tr><td>5º</td><td>5555</td></tr>
    </tbody></table>
    <h3>Resultado do Jogo do Bicho BOA SORTE - GOIÁS, 14h</h3><p>25/11/2026</p>
    <table><tbody>
      <tr><td>1º</td><td>6666</td></tr><tr><td>2º</td><td>7777</td></tr><tr><td>3º</td><td>8888</td></tr><tr><td>4º</td><td>9999</td></tr><tr><td>5º</td><td>0000</td></tr>
    </tbody></table>
  `;
  const goItems = bichoLiveService.parseResultadoFacilHtml(rfHtmlGo, 'GO', '2026-11-25');
  assert.equal(goItems.length, 2);
  assert.equal(goItems[0].loteria, 'look');
  assert.equal(goItems[1].loteria, 'boasorte');

  const dnpHtml = `
    <h3>Sorteio das 12 Horas</h3>
    <time datetime="2026-11-25">25/11/2026</time>
    <table class="resultado-tabela"><tbody>
      <tr><td>1º</td><td>1415</td><td>Borboleta (4)</td></tr>
      <tr><td>2º</td><td>2415</td><td>Borboleta (4)</td></tr>
      <tr><td>3º</td><td>3415</td><td>Borboleta (4)</td></tr>
      <tr><td>4º</td><td>4415</td><td>Borboleta (4)</td></tr>
      <tr><td>5º</td><td>5415</td><td>Borboleta (4)</td></tr>
      <tr><td>6º</td><td>25737</td><td>Soma</td></tr>
    </tbody></table>
  `;
  const nacItems = bichoLiveService.parseDeuNoPosteHtml(dnpHtml, 'nacional', '2026-11-25');
  assert.equal(nacItems.length, 1);
  assert.equal(nacItems[0].loteria, 'nacional');
  assert.equal(nacItems[0].horarioCodigo, 'lt_nacional_12');
  assert.deepEqual(nacItems[0].milhares, ['1415', '2415', '3415', '4415', '5415']);
});

test('sportsLiveService parses ESPN scoreboard and resolves finished match outcome', async () => {
  sportsLiveService.clearSportsCache();
  const mockFetch = async () => makeJsonResponse({
    events: [
      {
        id: '999001',
        date: '2026-11-25T20:00Z',
        status: { type: { state: 'post', shortDetail: 'Final' } },
        competitions: [{
          competitors: [
            { homeAway: 'home', score: '2', team: { displayName: 'Flamengo' } },
            { homeAway: 'away', score: '1', team: { displayName: 'Palmeiras' } }
          ]
        }]
      }
    ]
  });

  const events = await sportsLiveService.getLiveSportsEvents({ forceRefresh: true, fetchImpl: mockFetch });
  assert.ok(events.length >= 1);
  const fla = events.find((e) => e.id === 'espn_999001');
  assert.ok(fla);
  assert.equal(fla.isFinished, true);
  assert.equal(sportsLiveService.resolveOutcomeForEvent(fla), 'HOME');
});

test('Real > Simulated precedence, live full sync settlement, Rifinha Federal draw, Atrasados, and SSE stream', async () => {
  dataStore.resetMemoryStore();
  caixaApiService.clearCaixaCache();
  bichoLiveService.clearBichoCache();
  sportsLiveService.clearSportsCache();

  const todayBrt = bichoLiveService.getBrasiliaTodayIso();
  const user = await dataStore.createTestUser({
    id: 'usr_rt_test',
    cpf: '44455566677',
    nome: 'Realtime Player',
    saldo: 200
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // 1. Apostar Quininha + Jogo do Bicho + Esportes (evento ESPN mockado que termina 2x1)
    const qBet = await request(server, 'POST', '/api/apostas', {
      tipo: 'quininha',
      modalidade: 'quininha_13d',
      colocacao: '1premio',
      palpites: ['01-02-03-04-05-06-07-08-09-10-11-12-13'],
      valor: 2,
      modo: 'cada',
      dataSorteio: todayBrt,
      loteriaSlug: 'quininha',
      horarioCodigo: `quininha_${todayBrt}`
    }, token);
    assert.equal(qBet.status, 201);

    const jbBet = await request(server, 'POST', '/api/apostas', {
      tipo: 'loterias',
      modalidade: 'milhar',
      colocacao: '1premio',
      palpites: ['9762'],
      valor: 1,
      modo: 'cada',
      dataSorteio: todayBrt,
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_ptrio_11'
    }, token);
    assert.equal(jbBet.status, 201);

    // 2. Publicar primeiro um simulador em lt_ptrio_11, depois o resultado real deve sobrescrevê-lo;
    //    e depois tentar publicar outro simulador não pode sobrescrever o real!
    await drawSchedulerService.publishDrawRecord({
      loteria: 'rio_federal',
      horarioCodigo: 'lt_ptrio_11',
      data: todayBrt,
      hora: '11:20',
      milhares: ['0000', '0000', '0000', '0000', '0000'],
      fonte: 'simulador',
      settle: false
    });

    const mockSyncFetch = async (url) => {
      if (url.includes('/api/federal')) {
        return makeJsonResponse({
          numero: 6120,
          dataApuracao: todayBrt,
          numeroConcursoProximo: 6121,
          dataProximoConcurso: todayBrt,
          dezenasSorteadasOrdemSorteio: ['014215', '030001', '020002', '020003', '050004']
        });
      }
      if (url.includes('/api/quina')) {
        return makeJsonResponse({
          numero: 7173,
          dataApuracao: todayBrt,
          numeroConcursoProximo: 7174,
          dataProximoConcurso: todayBrt,
          listaDezenas: ['01', '02', '03', '04', '05']
        });
      }
      if (url.includes('/api/megasena')) {
        return makeJsonResponse({
          numero: 3000,
          dataApuracao: todayBrt,
          listaDezenas: ['01', '02', '03', '04', '05', '06']
        });
      }
      if (url.includes('/api/lotofacil')) {
        return makeJsonResponse({
          numero: 3501,
          dataApuracao: todayBrt,
          listaDezenas: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']
        });
      }
      if (url.includes('resultado-do-jogo-do-bicho/RJ')) {
        return makeHtmlResponse(`
          <h3 class="g">Resultado do Jogo do Bicho RJ, 11:20, PTM</h3>
          <p>${todayBrt.split('-').reverse().join('/')}</p>
          <table><tbody>
            <tr><td>1º</td><td>9762</td></tr><tr><td>2º</td><td>1111</td></tr><tr><td>3º</td><td>2222</td></tr><tr><td>4º</td><td>3333</td></tr><tr><td>5º</td><td>4444</td></tr>
          </tbody></table>
        `);
      }
      if (url.includes('espn.com')) {
        return makeJsonResponse({
          events: [{
            id: '777111',
            date: `${todayBrt}T18:00Z`,
            status: { type: { state: 'post', shortDetail: 'Final' } },
            competitions: [{
              competitors: [
                { homeAway: 'home', score: '3', team: { displayName: 'Brasil' } },
                { homeAway: 'away', score: '0', team: { displayName: 'Argentina' } }
              ]
            }]
          }]
        });
      }
      return makeHtmlResponse('');
    };

    const syncSummary = await realtimeSyncService.runFullRealtimeSync({
      dateISO: todayBrt,
      forceRefresh: true,
      settle: true,
      fetchImpl: mockSyncFetch
    });

    assert.equal(syncSummary.ok, true);
    assert.equal(syncSummary.caixaIngested, 4);
    assert.ok(syncSummary.bichoIngested >= 1);
    assert.ok(syncSummary.winners >= 2, 'Quininha and Milhar 9762 must win');

    // Simulador não pode sobrescrever resultado real
    const skipped = await drawSchedulerService.publishDrawRecord({
      loteria: 'rio_federal',
      horarioCodigo: 'lt_ptrio_11',
      data: todayBrt,
      hora: '11:20',
      milhares: ['1111', '2222', '3333', '4444', '5555'],
      fonte: 'simulador',
      settle: false
    });
    assert.equal(skipped.action, 'skipped_real_precedence');
    assert.equal(skipped.resultado.premios[0].milhar, '9762');
    assert.equal(skipped.resultado.fonte, 'resultadofacil');

    // Atrasados deve reconhecer dados reais
    const atrRes = await request(server, 'GET', '/api/jogos/atrasados?loteria=rio_federal&colocacao=1');
    assert.equal(atrRes.status, 200);
    assert.equal(atrRes.body.realDrawsCount > 0, true);
    const leao = atrRes.body.animals.find((a) => a.grupo === 16);
    assert.equal(leao.days, 0);
    assert.equal(leao.fromRealData, true);

    // Rifinha pela Federal (mockando fetch da Caixa no app.locals)
    app.locals.caixaFetchImpl = mockSyncFetch;
    const buyRifa = await request(server, 'POST', '/api/v1/app/raffles', { idRaffle: 'rf_zbixo_2026_open', quantity: 1 }, token);
    assert.equal(buyRifa.status, 201);
    const drawRifa = await request(server, 'POST', '/api/v1/app/raffles/rf_zbixo_2026_open/draw', { useFederal: true }, token);
    assert.equal(drawRifa.status, 200);
    assert.equal(drawRifa.body.raffle.winningQuota, 4215); // últimos 4 dígitos de 014215
    assert.equal(drawRifa.body.raffle.federalConcurso, 6120);

    // SSE Stream deve responder event: connected imediatamente
    const sseFrame = await new Promise((resolve, reject) => {
      const addr = server.address();
      const req = http.get(`http://127.0.0.1:${addr.port}/api/resultados/stream`, (res) => {
        res.once('data', (chunk) => {
          req.destroy();
          resolve({ status: res.statusCode, chunk: chunk.toString('utf8'), contentType: res.headers['content-type'] });
        });
      });
      req.on('error', reject);
    });
    assert.equal(sseFrame.status, 200);
    assert.match(sseFrame.contentType, /text\/event-stream/);
    assert.match(sseFrame.chunk, /event: connected/);
  } finally {
    delete app.locals.caixaFetchImpl;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('settlementService.expandTo10Prizes matches MegaBixo exact 6th-10th transposition & sum rule', () => {
  const settlementService = require('../src/services/settlementService');
  const cases = [
    { name: 'PT RIO 09HS', p15: ['3431', '4405', '8955', '1659', '4762'], expected610: ['3481', '4496', '3055', '1559', '5803'] },
    { name: 'PT RIO 11HS', p15: ['9762', '0799', '8875', '3907', '2394'], expected610: ['9083', '7789', '6970', '2957', '2536'] },
    { name: 'PT RIO 14HS', p15: ['6091', '5195', '8031', '4288', '7007'], expected610: ['6584', '0102', '9938', '1518', '8754'] },
    { name: 'NACIONAL 12HS', p15: ['1415', '8816', '6117', '9994', '9115'], expected610: ['1869', '4819', '1119', '5674', '8938'] },
    { name: 'LOOK 14HS', p15: ['3959', '9070', '6751', '5063', '0909'], expected610: ['3965', '9070', '5756', '9013', '3556'] },
    { name: 'PT SP 13HS', p15: ['5775', '5304', '3122', '3987', '2631'], expected610: ['5533', '7319', '7028', '5427', '6126'] },
    { name: 'BOASORTE 14HS', p15: ['7730', '3418', '3184', '9808', '9604'], expected610: ['7339', '7418', '3180', '0848', '2529'] },
  ];
  for (const c of cases) {
    const out = settlementService.expandTo10Prizes(c.p15);
    assert.equal(out.length, 10, c.name);
    assert.deepEqual(out.slice(0, 5).map((p) => p.milhar), c.p15, `${c.name} 1-5`);
    assert.deepEqual(out.slice(5, 10).map((p) => p.milhar), c.expected610, `${c.name} 6-10`);
  }
});

test('caixaApiService retries direct Caixa API before mirrors, probes next contest, and backfills recent draws', async () => {
  caixaApiService.clearCaixaCache();

  let quinaLatestAttempts = 0;
  const mockFetch = async (url) => {
    if (url.endsWith('/api/quina')) {
      quinaLatestAttempts++;
      if (quinaLatestAttempts === 1) {
        return makeJsonResponse({ message: 'transient 500' }, 500);
      }
      return makeJsonResponse({
        numero: 7185,
        dataApuracao: '13/12/2026',
        numeroConcursoProximo: 7186,
        dataProximoConcurso: '14/12/2026',
        listaDezenas: ['13', '18', '66', '76', '78']
      });
    }
    if (url.endsWith('/api/quina/7186')) {
      return makeJsonResponse({
        numero: 7186,
        dataApuracao: '14/12/2026',
        numeroConcursoProximo: 7187,
        dataProximoConcurso: '15/12/2026',
        listaDezenas: ['05', '12', '24', '55', '80']
      });
    }
    if (url.endsWith('/api/quina/7184')) {
      return makeJsonResponse({
        numero: 7184,
        dataApuracao: '11/12/2026',
        numeroConcursoProximo: 7185,
        dataProximoConcurso: '13/12/2026',
        listaDezenas: ['01', '10', '20', '30', '40']
      });
    }
    if (url.endsWith('/api/quina/7183')) {
      return makeJsonResponse({
        numero: 7183,
        dataApuracao: '10/12/2026',
        numeroConcursoProximo: 7184,
        dataProximoConcurso: '11/12/2026',
        listaDezenas: ['02', '11', '21', '31', '41']
      });
    }
    if (url.endsWith('/api/federal')) {
      return makeJsonResponse({
        numero: 6125,
        dataApuracao: '13/12/2026',
        numeroConcursoProximo: 6126,
        dataProximoConcurso: '',
        dezenasSorteadasOrdemSorteio: ['005747', '065578', '048709', '028391', '053200']
      });
    }
    if (url.endsWith('/api/megasena')) {
      return makeJsonResponse({
        numero: 3098,
        dataApuracao: '13/12/2026',
        numeroConcursoProximo: 3099,
        dataProximoConcurso: '15/12/2026',
        listaDezenas: ['14', '16', '25', '33', '34', '35']
      });
    }
    if (url.endsWith('/api/lotofacil')) {
      return makeJsonResponse({
        numero: 3853,
        dataApuracao: '13/12/2026',
        numeroConcursoProximo: 3854,
        dataProximoConcurso: '14/12/2026',
        listaDezenas: ['01', '02', '04', '05', '07', '09', '11', '14', '16', '17', '18', '20', '21', '23', '24']
      });
    }
    return makeJsonResponse({}, 500);
  };

  // Retry direto na Caixa sem cair em mirror
  const quinaRetried = await caixaApiService.fetchCaixaModality('quina', {
    forceRefresh: true,
    directOnly: true,
    directRetries: 2,
    probeNextContest: false,
    fetchImpl: mockFetch
  });
  assert.equal(quinaRetried.fonte, 'caixa_oficial');
  assert.equal(quinaRetried.directBankApi, true);
  assert.equal(quinaRetried.concurso, 7185);
  assert.equal(quinaLatestAttempts, 2);

  // Sonda de próximo concurso (anti-cache CDN)
  const quinaProbed = await caixaApiService.fetchCaixaModality('quina', {
    forceRefresh: true,
    directOnly: true,
    probeNextContest: true,
    fetchImpl: mockFetch
  });
  assert.equal(quinaProbed.concurso, 7186);
  assert.equal(quinaProbed.horarioCodigo, 'quininha_2026-12-14');

  // Alinhamento canônico de horarioCodigo + dataProximoConcurso calculada para Federal
  const fed = await caixaApiService.fetchCaixaModality('federal', { forceRefresh: true, directOnly: true, fetchImpl: mockFetch });
  const mega = await caixaApiService.fetchCaixaModality('megasena', { forceRefresh: true, directOnly: true, fetchImpl: mockFetch });
  const lot = await caixaApiService.fetchCaixaModality('lotofacil', { forceRefresh: true, directOnly: true, fetchImpl: mockFetch });
  assert.equal(fed.horarioCodigo, 'lt_federal_20');
  assert.equal(fed.dataProximoConcurso, '2026-12-16');
  assert.equal(mega.horarioCodigo, 'megasena_cef_2026-12-13');
  assert.equal(lot.horarioCodigo, 'lotofacil_2026-12-13');

  // Backfill de concursos recentes (count = 3 para Quina sem probe -> 7185, 7184, 7183)
  caixaApiService.clearCaixaCache();
  const recent = await caixaApiService.fetchRecentCaixaDraws({
    count: 3,
    forceRefresh: true,
    probeNextContest: false,
    directOnly: true,
    fetchImpl: mockFetch
  });
  const quinaConcs = recent.items.filter((i) => i.modalidade === 'quina').map((i) => i.concurso).sort((a, b) => a - b);
  assert.deepEqual(quinaConcs, [7183, 7184, 7185]);
});

test('Priority precedence protects caixa_oficial Federal from resultadofacil, settles lt_fed_19, disables premature simulator, and exposes SLA', async () => {
  dataStore.resetMemoryStore();
  caixaApiService.clearCaixaCache();

  const todayBrt = bichoLiveService.getBrasiliaTodayIso();
  const user = await dataStore.createTestUser({
    id: 'usr_fed_sla_test',
    cpf: '55566677788',
    nome: 'Federal SLA Player',
    saldo: 100
  });
  const token = jwt.sign({ id: user.id, cpf: user.cpf }, getJwtSecret(), { expiresIn: '1h' });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    // 1. Aposta na Federal com código legado lt_fed_19 deve liquidar com lt_federal_20 oficial da Caixa
    const fedBet = await request(server, 'POST', '/api/apostas', {
      tipo: 'federal',
      modalidade: 'milhar',
      colocacao: '1premio',
      palpites: ['5747'],
      valor: 2,
      modo: 'cada',
      dataSorteio: todayBrt,
      loteriaSlug: 'rio_federal',
      horarioCodigo: 'lt_fed_19'
    }, token);
    assert.equal(fedBet.status, 201);

    // 2. Publicar Federal oficial da Caixa (prioridade 100)
    const caixaPub = await drawSchedulerService.publishDrawRecord({
      loteria: 'rio_federal',
      horarioCodigo: 'lt_federal_20',
      horarioNome: 'FEDERAL #6125',
      data: todayBrt,
      hora: '20:00',
      milhares: ['5747', '5578', '8709', '8391', '3200'],
      fonte: 'caixa_oficial',
      concurso: 6125,
      proximoConcurso: 6126,
      dataProximoConcurso: '2026-12-16',
      settle: true
    });
    assert.equal(caixaPub.action, 'inserted');
    assert.equal(caixaPub.settlement.winners, 1);

    // 3. Resultado Fácil (prioridade 60) NÃO pode sobrescrever caixa_oficial (prioridade 100)
    const rfAttempt = await drawSchedulerService.publishDrawRecord({
      loteria: 'rio_federal',
      horarioCodigo: 'lt_federal_20',
      horarioNome: 'FEDERAL 20HS',
      data: todayBrt,
      hora: '20:00',
      milhares: ['9999', '8888', '7777', '6666', '5555'],
      fonte: 'resultadofacil',
      settle: false
    });
    assert.equal(rfAttempt.action, 'skipped_higher_priority_source');
    assert.equal(rfAttempt.resultado.fonte, 'caixa_oficial');
    assert.equal(rfAttempt.resultado.concurso, 6125);
    assert.equal(rfAttempt.resultado.premios[0].milhar, '5747');

    // 4. ensureDailyResultsPopulated com allowSimulatedFallback: false NÃO fabrica sorteios 'simulador'
    const simBlocked = await drawSchedulerService.ensureDailyResultsPopulated(todayBrt, {
      settle: false,
      allowSimulatedFallback: false
    });
    assert.deepEqual(simBlocked, []);
    const mem = dataStore.getMemoryStore();
    assert.equal(mem.resultados.some((r) => r.fonte === 'simulador'), false);

    // 5. GET /api/resultados/status expõe bloco realtime.sla (maxDelaySeconds: 600) e providers.caixa.modalities
    const statusRes = await request(server, 'GET', '/api/resultados/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.realtime.sla.maxDelaySeconds, 600);
    assert.equal(typeof statusRes.body.realtime.sla.targetSyncIntervalSeconds, 'number');
    assert.ok(statusRes.body.realtime.sla.targetSyncIntervalSeconds <= 300);
    assert.ok('modalities' in statusRes.body.realtime.providers.caixa);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('bichoLiveService PB ignores Campina Grande and extracts LOTEP exclusively', () => {
  const pbHtml = `
    <h3>Resultado do Jogo do Bicho CAMPINA GRANDE - PB, 10:45</h3>
    <p>14/12/2026</p>
    <table><tbody>
      <tr><td>1º</td><td>2487</td></tr><tr><td>2º</td><td>7923</td></tr><tr><td>3º</td><td>8614</td></tr><tr><td>4º</td><td>7657</td></tr><tr><td>5º</td><td>8540</td></tr>
    </tbody></table>
    <h3>Resultado do Jogo do Bicho LOTEP - PB, 10:45</h3>
    <p>14/12/2026</p>
    <table><tbody>
      <tr><td>1º</td><td>5698</td></tr><tr><td>2º</td><td>9642</td></tr><tr><td>3º</td><td>9776</td></tr><tr><td>4º</td><td>2446</td></tr><tr><td>5º</td><td>4760</td></tr>
    </tbody></table>
  `;
  const items = bichoLiveService.parseResultadoFacilHtml(pbHtml, 'PB', '2026-12-14');
  assert.equal(items.length, 1);
  assert.equal(items[0].loteria, 'lotep');
  assert.equal(items[0].horarioCodigo, 'lt_lotep_10');
  assert.deepEqual(items[0].milhares, ['5698', '9642', '9776', '2446', '4760']);
});

test('zbixoOwnDrawService generates deterministic due draws with priority 95 > simulador', async () => {
  const zbixoOwnDrawService = require('../src/services/zbixoOwnDrawService');
  dataStore.resetMemoryStore();

  const dueMorning = zbixoOwnDrawService.getDueOwnDraws('2026-12-14', {
    nowHHMM: '09:00',
    todayISO: '2026-12-14'
  });
  assert.ok(dueMorning.length > 0);
  assert.ok(dueMorning.every((d) => d.fonte === 'zbixo_oficial'));
  assert.ok(dueMorning.every((d) => d.hora <= '09:00'));
  assert.ok(dueMorning.some((d) => d.loteria === 'zbixo_24h' && d.horarioCodigo === 'lt_zbixo24_09'));
  assert.ok(dueMorning.some((d) => d.loteria === 'zbixo_prime' && d.horarioCodigo === 'lt_zbixoprime_09'));
  assert.ok(dueMorning.some((d) => d.loteria === 'zbixo_turbo' && d.horarioCodigo === 'lt_zbixoturbo_09'));
  assert.equal(dueMorning.some((d) => d.hora > '09:00'), false);

  const m1 = zbixoOwnDrawService.generateOwnMilhares('2026-12-14', 'lt_zbixo24_09');
  const m2 = zbixoOwnDrawService.generateOwnMilhares('2026-12-14', 'lt_zbixo24_09');
  assert.deepEqual(m1, m2);
  assert.equal(m1.length, 5);
  assert.ok(realtimeSyncService.getSourcePriority('zbixo_oficial') > realtimeSyncService.getSourcePriority('simulador'));

  const outOwn = await drawSchedulerService.publishDrawRecord({
    loteria: 'zbixo_24h',
    horarioCodigo: 'lt_zbixo24_09',
    horarioNome: 'ZBIXO 24H 09HS',
    data: '2026-12-14',
    hora: '09:00',
    milhares: m1,
    fonte: 'zbixo_oficial',
    settle: false,
    persistPg: false
  });
  assert.equal(outOwn.action, 'inserted');

  const simAttempt = await drawSchedulerService.publishDrawRecord({
    loteria: 'zbixo_24h',
    horarioCodigo: 'lt_zbixo24_09',
    data: '2026-12-14',
    hora: '09:00',
    milhares: ['0000', '1111', '2222', '3333', '4444'],
    fonte: 'simulador',
    settle: false,
    persistPg: false
  });
  assert.equal(simAttempt.action, 'skipped_real_precedence');
});

test('bichoLiveService parses BichoRS card.php HTML and DeuNoPoste RS HTML', () => {
  const bichoRsHtml = `
    <div>Resultado das 14h Estadual</div>
    <div>1o: 4201 01 - Avestruz 2o: 5573 19 - Pavão 3o: 7982 21 - Touro 4o: 0319 05 - Cachorro 5o: 4804 01 - Avestruz 6o (soma): 2879 20 - Peru</div>
    <div>Resultado das 18h Estadual</div>
    <div>1o: 1598 25 - Vaca 2o: 6432 08 - Camelo 3o: 4445 12 - Elefante 4o: 4192 23 - Urso 5o: 3927 07 - Carneiro 6o (soma): 0594 24 - Veado</div>
  `;
  const rsItems = bichoLiveService.parseBichoRsHtml(bichoRsHtml, '2026-12-11');
  assert.equal(rsItems.length, 2);
  assert.equal(rsItems[0].loteria, 'sorte');
  assert.equal(rsItems[0].horarioCodigo, 'lt_sorte_14');
  assert.equal(rsItems[0].fonte, 'bichors');
  assert.deepEqual(rsItems[0].milhares, ['4201', '5573', '7982', '0319', '4804']);
  assert.equal(rsItems[1].horarioCodigo, 'lt_sorte_18');
  assert.deepEqual(rsItems[1].milhares, ['1598', '6432', '4445', '4192', '3927']);

  const dnpRsHtml = `
    <h3>Sorteio das 14 Horas</h3>
    <time datetime="2026-12-14">14/12/2026</time>
    <table class="resultado-tabela"><tbody>
      <tr><td>1º</td><td>1111</td></tr><tr><td>2º</td><td>2222</td></tr><tr><td>3º</td><td>3333</td></tr><tr><td>4º</td><td>4444</td></tr><tr><td>5º</td><td>5555</td></tr>
    </tbody></table>
  `;
  const dnpRsItems = bichoLiveService.parseDeuNoPosteHtml(dnpRsHtml, 'rs', '2026-12-14');
  assert.equal(dnpRsItems.length, 1);
  assert.equal(dnpRsItems[0].loteria, 'sorte');
  assert.equal(dnpRsItems[0].horarioCodigo, 'lt_sorte_14');
});
