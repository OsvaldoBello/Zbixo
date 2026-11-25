const crypto = require('node:crypto');
const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');

const SCRATCH_SYMBOLS = [
  { symbol: 'TIGRE', prize: 50, weight: 2 },
  { symbol: 'LEAO', prize: 15, weight: 6 },
  { symbol: 'AGUIA', prize: 5, weight: 12 },
  { symbol: 'AVESTRUZ', prize: 2, weight: 20 },
  { symbol: 'MOEDA', prize: 1, weight: 30 },
  { symbol: 'TREVO', prize: 0, weight: 30 }
];

const BICHOS_25 = [
  'Avestruz', 'Águia', 'Burro', 'Borboleta', 'Cachorro',
  'Cabra', 'Carneiro', 'Camelo', 'Cobra', 'Coelho',
  'Cavalo', 'Elefante', 'Galo', 'Gato', 'Jacaré',
  'Leão', 'Macaco', 'Porco', 'Pavão', 'Peru',
  'Touro', 'Tigre', 'Urso', 'Veado', 'Vaca'
];

function buildScratchGrid() {
  const grid = [];
  const pool = ['TIGRE', 'LEAO', 'AGUIA', 'AVESTRUZ', 'MOEDA', 'TREVO'];
  const roll = crypto.randomInt(0, 100);
  if (roll < 35) {
    const winTier = roll < 2 ? SCRATCH_SYMBOLS[0] : roll < 8 ? SCRATCH_SYMBOLS[1] : roll < 18 ? SCRATCH_SYMBOLS[2] : SCRATCH_SYMBOLS[3];
    const indices = new Set();
    while (indices.size < 3) indices.add(crypto.randomInt(0, 9));
    for (let i = 0; i < 9; i++) {
      if (indices.has(i)) {
        grid.push(winTier.symbol);
      } else {
        const others = pool.filter((s) => s !== winTier.symbol);
        grid.push(others[crypto.randomInt(0, others.length)]);
      }
    }
    return { grid, win: true, prize: winTier.prize, symbol: winTier.symbol };
  }

  // Non-winning grid: ensure no symbol repeats >= 3 times
  const counts = {};
  for (let i = 0; i < 9; i++) {
    const available = pool.filter((s) => (counts[s] || 0) < 2);
    const pick = available[crypto.randomInt(0, available.length)];
    counts[pick] = (counts[pick] || 0) + 1;
    grid.push(pick);
  }
  return { grid, win: false, prize: 0, symbol: null };
}

router.post('/scratch/player', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  let qty = mem.raspadinhaSaldos.get(req.user.id);
  if (qty === undefined) {
    const pgRow = await dataStore.pgQuery(
      `SELECT quantity FROM public.raspadinha_saldos WHERE user_id = $1 LIMIT 1`,
      [req.user.id]
    );
    qty = pgRow?.rows?.[0] ? Number(pgRow.rows[0].quantity) : 0;
    mem.raspadinhaSaldos.set(req.user.id, qty);
  }
  res.json({ quantity: qty });
});

router.post('/scratch/purchase', authMiddleware, async (req, res) => {
  const qty = Math.floor(Number(req.body?.quantity || 0));
  if (!(qty > 0) || qty > 100) {
    return res.status(400).json({ message: 'Informe uma quantidade válida (1 a 100).' });
  }
  const rawPrice = Number(req.body?.unitPrice ?? 1.0);
  const unitPrice = [1, 2, 5, 10, 20].includes(rawPrice) ? rawPrice : 1.0;
  const totalCost = walletService.round2(qty * unitPrice);
  try {
    await walletService.debitForWager(req.user.id, totalCost, {
      txType: 'compra_raspadinha',
      description: `Compra de ${qty} Raspadinha(s) R$ ${unitPrice.toFixed(2)}`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const mem = dataStore.getMemoryStore();
  if (!mem.raspadinhaUnitPrice) mem.raspadinhaUnitPrice = new Map();
  mem.raspadinhaUnitPrice.set(req.user.id, unitPrice);
  const nextQty = (mem.raspadinhaSaldos.get(req.user.id) || 0) + qty;
  mem.raspadinhaSaldos.set(req.user.id, nextQty);
  await dataStore.pgQuery(
    `INSERT INTO public.raspadinha_saldos (user_id, quantity) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET quantity = $2, updated_at = NOW()`,
    [req.user.id, nextQty]
  );
  res.json({ ok: true, quantity: nextQty, unitPrice, totalPaid: totalCost });
});

router.post('/scratch/bet', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  let curQty = mem.raspadinhaSaldos.get(req.user.id);
  if (curQty === undefined) {
    const pgRow = await dataStore.pgQuery(
      `SELECT quantity FROM public.raspadinha_saldos WHERE user_id = $1 LIMIT 1`,
      [req.user.id]
    );
    curQty = pgRow?.rows?.[0] ? Number(pgRow.rows[0].quantity) : 0;
    mem.raspadinhaSaldos.set(req.user.id, curQty);
  }
  if (curQty < 1) {
    return res.status(400).json({ message: 'Você não possui raspadinhas disponíveis. Compre antes de raspar.' });
  }

  const rawPrice = Number(req.body?.unitPrice ?? mem.raspadinhaUnitPrice?.get(req.user.id) ?? 1.0);
  const unitPrice = [1, 2, 5, 10, 20].includes(rawPrice) ? rawPrice : 1.0;

  const nextQty = curQty - 1;
  mem.raspadinhaSaldos.set(req.user.id, nextQty);

  const rawOutcome = buildScratchGrid();
  const scaledPrize = rawOutcome.win && rawOutcome.prize > 0
    ? walletService.round2(rawOutcome.prize * unitPrice)
    : 0;
  const outcome = { ...rawOutcome, prize: scaledPrize, unitPrice };
  if (outcome.win && outcome.prize > 0) {
    await walletService.adjustBalance(req.user.id, {
      balanceType: 'PREMIO',
      delta: outcome.prize,
      txType: 'premio_raspadinha',
      description: `Prêmio Raspadinha (${outcome.symbol})`
    });
  }

  const playId = crypto.randomUUID();
  mem.raspadinhaJogadas.unshift({
    id: playId,
    user_id: req.user.id,
    unitPrice,
    grid: outcome.grid,
    matchedSymbol: outcome.symbol,
    win: outcome.win,
    prize: outcome.prize,
    createdAt: new Date().toISOString()
  });
  await dataStore.pgQuery(
    `UPDATE public.raspadinha_saldos SET quantity = $2, updated_at = NOW() WHERE user_id = $1`,
    [req.user.id, nextQty]
  );
  await dataStore.pgQuery(
    `INSERT INTO public.raspadinha_jogadas (id, user_id, unit_price, grid_json, matched_symbol, prize_amount) VALUES ($1, $2, $3, $4, $5, $6)`,
    [playId, req.user.id, unitPrice, JSON.stringify(outcome.grid), outcome.symbol, outcome.prize]
  );

  res.json({ ...outcome, quantity: nextQty });
});

const ROULETTE_RED = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const ROULETTE_BLACK = new Set([2,4,6,8,10,11,13,15,17,20,22,24,26,28,29,31,33,35]);

const CLASSIC_ROULETTE_TYPES = new Set([
  'NUMERO', 'VERMELHO', 'PRETO', '1A18', '19A36', 'DUZ1', 'DUZ2', 'DUZ3'
]);

router.post('/roulette/bet', authMiddleware, async (req, res) => {
  const stake = walletService.round2(Number(req.body?.value || 0));
  const betType = String(req.body?.type || '').toUpperCase();
  const chosenNumber = req.body?.chosenNumber != null ? Number(req.body.chosenNumber) : null;
  const isMegaType = ['PAR', 'IMPAR', 'ZEBRA'].includes(betType);
  const isClassicType = CLASSIC_ROULETTE_TYPES.has(betType);
  if (!isMegaType && !isClassicType) {
    return res.status(400).json({ message: 'Tipo inválido. Use PAR, IMPAR, ZEBRA ou opção válida da roleta.' });
  }
  if (betType === 'NUMERO' && (chosenNumber == null || Number.isNaN(chosenNumber) || chosenNumber < 0 || chosenNumber > 36)) {
    return res.status(400).json({ message: 'Informe chosenNumber entre 0 e 36.' });
  }
  if (!(stake > 0) || stake > 1000) {
    return res.status(400).json({ message: 'Valor de aposta inválido.' });
  }

  try {
    await walletService.debitForWager(req.user.id, stake, {
      txType: 'aposta_roletinha',
      description: `Roletinha (${betType})`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const number = isMegaType ? crypto.randomInt(0, 25) : crypto.randomInt(0, 37);
  const isZebra = number === 0;
  const parity = isZebra ? 'ZEBRA' : number % 2 === 0 ? 'PAR' : 'IMPAR';
  const animal = isZebra ? 'Zebra' : BICHOS_25[(number - 1) % 25] || BICHOS_25[0];

  let win = false;
  let multiplier = 2;
  if (isMegaType) {
    win = betType === parity;
    multiplier = betType === 'ZEBRA' ? 10 : 2;
  } else if (betType === 'NUMERO') {
    win = number === chosenNumber;
    multiplier = 36;
  } else if (betType === 'VERMELHO') {
    win = ROULETTE_RED.has(number);
    multiplier = 2;
  } else if (betType === 'PRETO') {
    win = ROULETTE_BLACK.has(number);
    multiplier = 2;
  } else if (betType === '1A18') {
    win = number >= 1 && number <= 18;
    multiplier = 2;
  } else if (betType === '19A36') {
    win = number >= 19 && number <= 36;
    multiplier = 2;
  } else if (betType === 'DUZ1') {
    win = number >= 1 && number <= 12;
    multiplier = 3;
  } else if (betType === 'DUZ2') {
    win = number >= 13 && number <= 24;
    multiplier = 3;
  } else if (betType === 'DUZ3') {
    win = number >= 25 && number <= 36;
    multiplier = 3;
  }
  const prize = win ? walletService.round2(stake * multiplier) : 0;

  if (win && prize > 0) {
    await walletService.adjustBalance(req.user.id, {
      balanceType: 'PREMIO',
      delta: prize,
      txType: 'premio_roletinha',
      description: `Prêmio Roletinha (${betType} #${number})`
    });
  }

  const mem = dataStore.getMemoryStore();
  const record = {
    id: crypto.randomUUID(),
    user_id: req.user.id,
    type: betType,
    chosenNumber,
    stake,
    number,
    animal,
    parity,
    isZebra,
    multiplier,
    win,
    prize,
    createdAt: new Date().toISOString()
  };
  mem.roletinhaJogadas.unshift(record);
  await dataStore.pgQuery(
    `INSERT INTO public.roletinha_jogadas (id, user_id, bet_type, stake, result_number, result_animal, multiplier, prize_amount) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [record.id, req.user.id, betType, stake, number, animal, multiplier, prize]
  );
  res.json(record);
});

module.exports = router;
