const crypto = require('node:crypto');
const dataStore = require('./dataStore');
const walletService = require('./walletService');
const { checkBetEngine } = require('../routes/jogos');

const MODALITY_COTATIONS_FALLBACK = {
  milhar: 8000,
  centena: 800,
  dezena: 80,
  unidade: 8,
  grupo: 20,
  quininha_13: 4000,
  quininha_13d: 5000,
  seninha_14: 2500,
  seninha_14d: 5000,
  lotinha_16d: 5000
};

function normalizePuleDate(input) {
  if (!input) return new Date().toISOString().slice(0, 10);
  if (input instanceof Date) return input.toISOString().slice(0, 10);
  const s = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
}

function normalizeStoredItems(r) {
  let raw = r.palpites;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [raw];
    }
  }
  const arr = Array.isArray(raw) ? raw : [];
  if (arr.length === 0) return [];

  const firstObj = arr.find((x) => x && typeof x === 'object' && !Array.isArray(x));
  if (firstObj && ('palpite' in firstObj || 'modalidade' in firstObj)) {
    return arr.map((it, idx) => ({
      id: it.id || `${r.id}_${idx}`,
      modalidade: String(it.modalidade || r.modalidade || r.tipo || 'milhar').toLowerCase(),
      modalidadeNome: it.modalidadeNome || String(it.modalidade || r.modalidade || '').toUpperCase(),
      colocacao: String(it.colocacao || r.colocacao || '1premio').toLowerCase(),
      colocacaoNome: it.colocacaoNome || String(it.colocacao || r.colocacao || '1 PRÊMIO').toUpperCase(),
      palpite: String(it.palpite || ''),
      modoValor: it.modoValor || r.modo_valor || 'cada',
      valorUnitario: Number(it.valorUnitario ?? 0),
      cotacao: Number(it.cotacao ?? 0),
      premioEstimado: Number(it.premioEstimado ?? 0),
      won: Boolean(it.won),
      award: Number(it.award || 0),
      hits: Number(it.hits || 0),
      winningNumber: it.winningNumber || null,
      matchedNumbers: Array.isArray(it.matchedNumbers) ? it.matchedNumbers : []
    }));
  }

  const totalValor = Number(r.valor || 0);
  const perUnit = walletService.round2(totalValor / Math.max(1, arr.length));
  const mult = Number(r.multiplicador || 1);
  const fator = Number(r.fator_colocacao || 1);
  const cotacao = Number((mult * fator).toFixed(2));
  const wonFlag = r.status === 'premiada' || r.status === 'ganhou';
  const perAward = wonFlag ? walletService.round2(Number(r.premio || 0) / Math.max(1, arr.length)) : 0;

  return arr.map((palpiteStr, idx) => ({
    id: `${r.id}_${idx}`,
    modalidade: String(r.modalidade || r.tipo || 'milhar').toLowerCase(),
    modalidadeNome: String(r.modalidade || r.tipo || '').toUpperCase(),
    colocacao: String(r.colocacao || '1premio').toLowerCase(),
    colocacaoNome: String(r.colocacao || '1 PRÊMIO').toUpperCase(),
    palpite: String(palpiteStr),
    modoValor: r.modo_valor || 'cada',
    valorUnitario: perUnit,
    cotacao,
    premioEstimado: walletService.round2(perUnit * cotacao),
    won: wonFlag,
    award: perAward,
    hits: wonFlag ? 1 : 0,
    winningNumber: r.numero_ganhador || null,
    matchedNumbers: []
  }));
}

function mapApostaRowToPule(r) {
  if (!r) return null;
  const codigoPule = Number(r.codigo_pule || 0) || r.codigo;
  const isCanceled = Boolean(r.is_canceled) || r.status === 'cancelada';
  const items = normalizeStoredItems(r);
  const firstWinning = items.find((i) => i.winningNumber)?.winningNumber || null;
  const numeroGanhador = r.numero_ganhador || r.numeroGanhador || firstWinning || null;

  return {
    id: r.id,
    idPule: r.id,
    codigoPule,
    codigo: r.codigo || String(codigoPule),
    user_id: r.user_id,
    tipo: r.tipo || 'loterias',
    game: r.game_code || r.tipo || 'LOTERIAS',
    descricao: r.descricao || `${String(r.loteria_slug || r.game_code || 'LOTERIA').toUpperCase()}`,
    modalidade: r.modalidade || items[0]?.modalidade || null,
    modalidadeNome: items[0]?.modalidadeNome || r.modalidade || '',
    colocacao: r.colocacao || items[0]?.colocacao || null,
    colocacaoNome: items[0]?.colocacaoNome || r.colocacao || '',
    executionDate: normalizePuleDate(r.execution_date || r.data_sorteio || r.data_aposta),
    dataSorteio: normalizePuleDate(r.execution_date || r.data_sorteio || r.data_aposta),
    loteriaSlug: r.loteria_slug,
    horarioCodigo: r.horario_codigo,
    isLucky: Boolean(r.sorte_extra),
    canCancel: !isCanceled && r.status === 'ativa',
    isCanceled,
    status: r.status,
    premio: Number(r.premio || 0),
    valor: Number(r.valor || 0),
    totalAmount: Number(r.valor || 0),
    numeroGanhador,
    numerosSorteados: r.numeros_sorteados || null,
    lotteries: [
      {
        idPuleLottery: (Number(codigoPule) || 1) * 10 + 1,
        idLottery: r.loteria_slug,
        idLotteryHour: r.horario_codigo || null,
        title: String(r.loteria_slug || r.game_code || 'LOTERIA').toUpperCase(),
        canceled: isCanceled
      }
    ],
    palpites: items.map((i) => i.palpite),
    items,
    data: r.data_aposta,
    createdAt: r.data_aposta,
    dataResultado: r.data_resultado || null,
    canceledAt: r.canceled_at || null
  };
}

async function createPule(userId, body = {}) {
  const mem = dataStore.getMemoryStore();
  const user = await dataStore.findUserById(userId);
  if (!user) throw Object.assign(new Error('Usuário não encontrado.'), { statusCode: 404 });

  const isCef = Boolean(body.lottery && !body.lotteries);
  const game = body.game || (isCef ? String(body.lottery?.idLottery || 'QUININHA').toUpperCase() : 'LOTERIAS');
  const gameLower = String(game).toLowerCase();
  const isSpecialGame = ['quininha', 'seninha', 'lotinha', 'uruguaia', 'federal'].includes(gameLower);
  const executionDate = normalizePuleDate(body.executionDate || (Array.isArray(body.executions) ? body.executions[0] : null));
  const lotteriesList = Array.isArray(body.lotteries) && body.lotteries.length > 0
    ? body.lotteries
    : [body.lottery || (
      isSpecialGame
        ? { idLottery: gameLower, idLotteryHour: `${gameLower}_20`, title: game.toUpperCase() }
        : { idLottery: 'rio_federal', idLotteryHour: 'lt_ptrio_18', title: 'PTN RIO 18HS' }
    )];
  const predictions = Array.isArray(body.predictions) ? body.predictions : [];

  if (predictions.length === 0) {
    throw Object.assign(new Error('Informe ao menos um palpite em predictions.'), { statusCode: 400 });
  }

  const isLucky = Boolean(body.isLucky);
  const builtItems = [];
  let totalAmount = 0;

  for (const pred of predictions) {
    const modKey = String(pred.idModality || pred.modalidade || 'milhar').toLowerCase();
    const colocacaoKey = String(pred.colocation || pred.colocacao || '1_premio').toLowerCase();
    const guesses = Array.isArray(pred.prediction) ? pred.prediction : [String(pred.prediction || '')];
    const unitPrice = walletService.round2(Number(pred.price ?? pred.valor ?? 1));
    const mode = pred.type === 'all' ? 'todos' : 'cada';

    if (!(unitPrice > 0)) {
      throw Object.assign(new Error('Valor da aposta inválido.'), { statusCode: 400 });
    }

    let cotacao = MODALITY_COTATIONS_FALLBACK[modKey] || 800;
    try {
      const calc = await checkBetEngine({
        tipo: isCef ? game.toLowerCase() : 'loterias',
        modalidade: modKey,
        colocacao: colocacaoKey,
        palpites: guesses,
        valor: unitPrice,
        modo: mode,
        sorteExtra: isLucky
      });
      if (calc.valid && calc.cotacaoEfetiva) {
        cotacao = calc.cotacaoEfetiva;
      }
    } catch { /* keep resolved fallback cotation for custom CEF keys */ }

    const itemTotal = mode === 'todos' ? unitPrice : walletService.round2(unitPrice * guesses.length);
    const perLotteryUnit = mode === 'todos' ? walletService.round2(unitPrice / Math.max(1, guesses.length)) : unitPrice;

    for (const g of guesses) {
      builtItems.push({
        id: crypto.randomUUID(),
        modalidade: modKey,
        modalidadeNome: modKey.toUpperCase(),
        colocacao: colocacaoKey,
        colocacaoNome: colocacaoKey.toUpperCase(),
        palpite: String(g),
        modoValor: mode,
        valorUnitario: perLotteryUnit,
        cotacao,
        premioEstimado: walletService.round2(perLotteryUnit * cotacao),
        won: false,
        award: 0,
        hits: 0,
        winningNumber: null,
        matchedNumbers: []
      });
    }
    totalAmount = walletService.round2(totalAmount + itemTotal * lotteriesList.length);
  }

  await walletService.debitForWager(userId, totalAmount, {
    txType: isCef ? 'aposta_cef' : 'aposta_loteria',
    description: `Pule ${game} (${lotteriesList.map((l) => l.title || l.idLottery).join(', ')})`
  });

  const codigoPule = mem.nextPuleSeq++;
  const puleId = crypto.randomUUID();
  const formattedLotteries = lotteriesList.map((l, idx) => ({
    idPuleLottery: codigoPule * 10 + idx + 1,
    idLottery: l.idLottery,
    idLotteryHour: l.idLotteryHour || null,
    title: l.title || String(l.idLottery || 'LOTERIA').toUpperCase(),
    canceled: false
  }));

  const tipoResolved = isCef
    ? (['quininha', 'seninha', 'lotinha'].includes(String(game).toLowerCase()) ? String(game).toLowerCase() : 'cef')
    : 'loterias';

  const puleRecord = {
    id: puleId,
    idPule: puleId,
    codigoPule,
    codigo: String(codigoPule),
    user_id: userId,
    tipo: tipoResolved,
    game,
    descricao: `Pule ${game} · ${formattedLotteries[0]?.title || ''}`.trim(),
    modalidade: builtItems[0]?.modalidade || null,
    modalidadeNome: builtItems[0]?.modalidadeNome || '',
    colocacao: builtItems[0]?.colocacao || null,
    colocacaoNome: builtItems[0]?.colocacaoNome || '',
    executionDate,
    dataSorteio: executionDate,
    loteriaSlug: String(lotteriesList[0]?.idLottery || game).toLowerCase(),
    horarioCodigo: lotteriesList[0]?.idLotteryHour ? String(lotteriesList[0].idLotteryHour) : null,
    horarioNome: formattedLotteries[0]?.title || '',
    isLucky,
    canCancel: true,
    isCanceled: false,
    status: 'ativa',
    premio: 0,
    valor: totalAmount,
    totalAmount,
    numeroGanhador: null,
    numerosSorteados: null,
    lotteries: formattedLotteries,
    predictions,
    palpites: builtItems.map((i) => i.palpite),
    items: builtItems,
    data: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };

  mem.apostas.unshift(puleRecord);
  await dataStore.pgQuery(
    `INSERT INTO public.apostas (id, codigo, codigo_pule, user_id, tipo, game_code, descricao, modalidade, colocacao, palpites, valor, status, data_sorteio, execution_date, loteria_slug, horario_codigo, sorte_extra)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ativa', $12, $12, $13, $14, $15) ON CONFLICT DO NOTHING`,
    [
      puleId,
      String(codigoPule).slice(-10),
      codigoPule,
      userId,
      tipoResolved,
      game,
      puleRecord.descricao,
      puleRecord.modalidade,
      puleRecord.colocacao,
      JSON.stringify(builtItems),
      totalAmount,
      executionDate,
      puleRecord.loteriaSlug,
      puleRecord.horarioCodigo,
      isLucky
    ]
  );
  return puleRecord;
}

async function cancelPule(userId, { idPule, idPuleLottery }) {
  const mem = dataStore.getMemoryStore();
  const idParam = String(idPule || '');
  let pule = mem.apostas.find(
    (a) => a.user_id === userId && (a.idPule === idParam || String(a.codigoPule) === idParam)
  );

  const pgRes = await dataStore.pgQuery(
    `SELECT * FROM public.apostas
     WHERE user_id = $1 AND (id::text = $2 OR codigo_pule::text = $2 OR codigo = $2)
     LIMIT 1`,
    [userId, idParam]
  );
  if (pgRes?.rows?.[0]) {
    const pgPule = mapApostaRowToPule(pgRes.rows[0]);
    if (pule) {
      pule.status = pgPule.status;
      pule.isCanceled = pgPule.isCanceled;
      pule.canCancel = pgPule.canCancel;
      pule.totalAmount = pgPule.totalAmount;
    } else {
      pule = pgPule;
      mem.apostas.unshift(pule);
    }
  }

  if (!pule) {
    throw Object.assign(new Error('Pule não encontrada.'), { statusCode: 404 });
  }
  if (pule.isCanceled || !pule.canCancel || pule.status !== 'ativa') {
    throw Object.assign(new Error('Esta pule não pode mais ser cancelada.'), { statusCode: 400 });
  }

  pule.isCanceled = true;
  pule.canCancel = false;
  pule.status = 'cancelada';
  pule.canceledAt = new Date().toISOString();
  for (const lot of pule.lotteries || []) {
    if (!idPuleLottery || lot.idPuleLottery === idPuleLottery) lot.canceled = true;
  }

  await dataStore.pgQuery(
    `UPDATE public.apostas SET status = 'cancelada', is_canceled = TRUE, canceled_at = $2 WHERE id = $1`,
    [pule.idPule, pule.canceledAt]
  );

  const bal = await walletService.adjustBalance(userId, {
    balanceType: 'SALDO',
    delta: pule.totalAmount,
    txType: 'estorno',
    description: `Cancelamento Pule #${pule.codigoPule}`,
    idempotencyKey: `cancel_pule_${pule.idPule}`
  });

  return { ok: true, canceled: true, idPule: pule.idPule, refundedAmount: pule.totalAmount, balances: bal };
}

module.exports = {
  createPule,
  cancelPule,
  normalizePuleDate,
  mapApostaRowToPule
};
