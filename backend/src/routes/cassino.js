const crypto = require('node:crypto');
const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');
const sportsLiveService = require('../services/sportsLiveService');

const CASINO_REEL_SYMBOLS = ['TIGRE', 'DRAGAO', 'MOEDA', 'PEIXE', 'ESTRELA', 'SETE'];
const SPORTS_EVENTS = sportsLiveService.FALLBACK_EVENTS;

router.get('/casino/games', (req, res) => {
  const mem = dataStore.getMemoryStore();
  const category = req.query.category ? String(req.query.category).toLowerCase() : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = 24;
  let games = mem.casinoGames;
  if (category) {
    games = games.filter((g) => String(g.category).toLowerCase() === category);
  }
  const start = (page - 1) * limit;
  const slice = games.slice(start, start + limit);
  res.json({ page, games: slice, hasMore: start + limit < games.length });
});

router.post('/casino/game-launch', authMiddleware, (req, res) => {
  const { gameCode = 'TD_74', platform = 'web', lobbyUrl = '/cassino' } = req.body || {};
  const mem = dataStore.getMemoryStore();
  const game = mem.casinoGames.find((g) => g.gameCode === gameCode) || mem.casinoGames[0];
  const sessionId = crypto.randomUUID();
  const session = {
    id: sessionId,
    user_id: req.user.id,
    gameCode: game.gameCode,
    gameName: game.name,
    gameType: 'casino',
    platform,
    lobbyUrl,
    status: 'active',
    startedAt: new Date().toISOString(),
    endedAt: null
  };
  mem.casinoSessions.unshift(session);
  dataStore.pgQuery(
    `INSERT INTO public.casino_sessions (id, user_id, game_code, game_type, platform, status) VALUES ($1, $2, $3, 'casino', $4, 'active')`,
    [sessionId, req.user.id, game.gameCode, platform]
  ).catch(() => {});
  res.json({
    sessionId,
    gameCode: game.gameCode,
    gameName: game.name,
    gameUrl: `/cassino/play/${sessionId}?gameCode=${encodeURIComponent(game.gameCode)}`
  });
});

router.post('/casino/play', authMiddleware, async (req, res) => {
  const { sessionId, gameCode = 'TD_74', stake } = req.body || {};
  const betVal = walletService.round2(Number(stake));
  if (!(betVal > 0) || betVal > 1000) {
    return res.status(400).json({ message: 'Valor de aposta inválido para cassino.' });
  }

  try {
    await walletService.debitForWager(req.user.id, betVal, {
      txType: 'aposta_cassino',
      description: `Cassino ${gameCode}`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const roll = crypto.randomInt(0, 100);
  let reels;
  let multiplier = 0;
  if (roll < 30) {
    const symIdx = roll < 3 ? 0 : roll < 10 ? 1 : roll < 20 ? 2 : 3;
    const sym = CASINO_REEL_SYMBOLS[symIdx];
    reels = [sym, sym, sym];
    multiplier = symIdx === 0 ? 10 : symIdx === 1 ? 5 : symIdx === 2 ? 3 : 2;
  } else {
    reels = [
      CASINO_REEL_SYMBOLS[crypto.randomInt(0, CASINO_REEL_SYMBOLS.length)],
      CASINO_REEL_SYMBOLS[crypto.randomInt(0, CASINO_REEL_SYMBOLS.length)],
      CASINO_REEL_SYMBOLS[crypto.randomInt(0, CASINO_REEL_SYMBOLS.length)]
    ];
    if (reels[0] === reels[1] && reels[1] === reels[2]) {
      multiplier = 2;
    }
  }

  const payout = multiplier > 0 ? walletService.round2(betVal * multiplier) : 0;
  if (payout > 0) {
    await walletService.adjustBalance(req.user.id, {
      balanceType: 'PREMIO',
      delta: payout,
      txType: 'premio_cassino',
      description: `Prêmio Cassino ${gameCode} (${multiplier}x)`
    });
  }

  const mem = dataStore.getMemoryStore();
  const round = {
    id: crypto.randomUUID(),
    sessionId: sessionId || null,
    user_id: req.user.id,
    gameCode,
    gameType: 'casino',
    stake: betVal,
    payout,
    multiplier,
    reels,
    win: payout > 0,
    createdAt: new Date().toISOString()
  };
  mem.casinoRounds.unshift(round);
  await dataStore.pgQuery(
    `INSERT INTO public.casino_rounds (id, session_id, user_id, game_code, game_type, stake, payout, outcome_json) VALUES ($1, $2, $3, $4, 'casino', $5, $6, $7)`,
    [round.id, sessionId || null, req.user.id, gameCode, betVal, payout, JSON.stringify({ reels, multiplier })]
  );
  res.json({ ok: true, win: payout > 0, reels, multiplier, payout, round });
});

router.post('/casino/terminate', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const sessionId = req.body?.sessionId;
  const endedAt = new Date().toISOString();
  for (const s of mem.casinoSessions) {
    if (s.user_id === req.user.id && (!sessionId || s.id === sessionId)) {
      s.status = 'terminated';
      s.endedAt = endedAt;
    }
  }
  await dataStore.pgQuery(
    sessionId
      ? `UPDATE public.casino_sessions SET status = 'terminated', ended_at = $3 WHERE id = $1 AND user_id = $2`
      : `UPDATE public.casino_sessions SET status = 'terminated', ended_at = $2 WHERE user_id = $1 AND status = 'active'`,
    sessionId ? [sessionId, req.user.id, endedAt] : [req.user.id, endedAt]
  );
  res.json({ ok: true, terminated: true });
});

router.post('/showball/game-launch', authMiddleware, (req, res) => {
  const mem = dataStore.getMemoryStore();
  const sessionId = crypto.randomUUID();
  const platform = req.body?.platform || 'web';
  mem.casinoSessions.unshift({
    id: sessionId,
    user_id: req.user.id,
    gameCode: 'SHOWBALL_90',
    gameName: 'Showball Bingo ZBIXO',
    gameType: 'showball',
    platform,
    status: 'active',
    startedAt: new Date().toISOString(),
    endedAt: null
  });
  dataStore.pgQuery(
    `INSERT INTO public.casino_sessions (id, user_id, game_code, game_type, platform, status) VALUES ($1, $2, 'SHOWBALL_90', 'showball', $3, 'active')`,
    [sessionId, req.user.id, platform]
  ).catch(() => {});
  res.json({ sessionId, gameUrl: `/bingo/play/${sessionId}` });
});

router.post('/showball/play', authMiddleware, async (req, res) => {
  const stake = walletService.round2(Number(req.body?.stake ?? req.body?.amount ?? 1));
  if (!(stake > 0) || stake > 500) {
    return res.status(400).json({ message: 'Valor de cartela Showball inválido.' });
  }

  try {
    await walletService.debitForWager(req.user.id, stake, {
      txType: 'aposta_showball',
      description: 'Showball Bingo ZBIXO'
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const cardSet = new Set();
  while (cardSet.size < 15) cardSet.add(crypto.randomInt(1, 91));
  const card = [...cardSet].sort((a, b) => a - b);

  const drawnSet = new Set();
  while (drawnSet.size < 30) drawnSet.add(crypto.randomInt(1, 91));
  const drawnBalls = [...drawnSet];

  const hits = card.filter((n) => drawnSet.has(n));
  const multiplier = hits.length >= 12 ? 25 : hits.length >= 9 ? 5 : hits.length >= 7 ? 2 : 0;
  const payout = multiplier > 0 ? walletService.round2(stake * multiplier) : 0;

  if (payout > 0) {
    await walletService.adjustBalance(req.user.id, {
      balanceType: 'PREMIO',
      delta: payout,
      txType: 'premio_showball',
      description: `Prêmio Showball (${hits.length} acertos)`
    });
  }

  const mem = dataStore.getMemoryStore();
  const round = {
    id: crypto.randomUUID(),
    user_id: req.user.id,
    gameCode: 'SHOWBALL_90',
    gameType: 'showball',
    stake,
    payout,
    hitsCount: hits.length,
    createdAt: new Date().toISOString()
  };
  mem.casinoRounds.unshift(round);
  await dataStore.pgQuery(
    `INSERT INTO public.casino_rounds (id, session_id, user_id, game_code, game_type, stake, payout, outcome_json) VALUES ($1, NULL, $2, 'SHOWBALL_90', 'showball', $3, $4, $5)`,
    [round.id, req.user.id, stake, payout, JSON.stringify({ card, drawnBalls, hits, multiplier })]
  );
  res.json({ ok: true, card, drawnBalls, hits, hitsCount: hits.length, multiplier, payout, win: payout > 0, round });
});

router.post('/sports/game-launch', authMiddleware, (req, res) => {
  const mem = dataStore.getMemoryStore();
  const sessionId = crypto.randomUUID();
  const platform = req.body?.live ? 'live' : 'prematch';
  mem.casinoSessions.unshift({
    id: sessionId,
    user_id: req.user.id,
    gameCode: 'SPORTSBOOK_ZBIXO',
    gameName: 'ZBIXO Esportes',
    gameType: 'sportsbook',
    platform,
    status: 'active',
    startedAt: new Date().toISOString(),
    endedAt: null
  });
  dataStore.pgQuery(
    `INSERT INTO public.casino_sessions (id, user_id, game_code, game_type, platform, status) VALUES ($1, $2, 'SPORTSBOOK_ZBIXO', 'sportsbook', $3, 'active')`,
    [sessionId, req.user.id, platform]
  ).catch(() => {});
  res.json({ sessionId, iframeUrl: `/sportsbook/play/${sessionId}` });
});

router.get('/sports/events', async (req, res) => {
  const forceRefresh = req.query.refresh === '1';
  const events = await sportsLiveService.getLiveSportsEvents({ forceRefresh });
  res.json({ events });
});

router.post('/sports/bet', authMiddleware, async (req, res) => {
  const { eventId, pick, stake } = req.body || {};
  let evt = sportsLiveService.findCachedEventById(eventId);
  if (!evt) {
    const liveList = await sportsLiveService.getLiveSportsEvents();
    evt = liveList.find((e) => e.id === eventId) || SPORTS_EVENTS.find((e) => e.id === eventId);
  }
  if (!evt) return res.status(404).json({ message: 'Evento esportivo não encontrado.' });
  const pickKey = String(pick || '').toUpperCase();
  const odd = evt.odds[pickKey];
  if (!odd) return res.status(400).json({ message: 'Seleção inválida (use HOME, DRAW ou AWAY).' });

  const betVal = walletService.round2(Number(stake));
  if (!(betVal > 0) || betVal > 5000) {
    return res.status(400).json({ message: 'Valor de aposta inválido.' });
  }

  try {
    await walletService.debitForWager(req.user.id, betVal, {
      txType: 'aposta_esportes',
      description: `Esportes: ${evt.home} x ${evt.away} (${pickKey})`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const potentialReturn = walletService.round2(betVal * odd);
  const mem = dataStore.getMemoryStore();
  const ticket = {
    id: crypto.randomUUID(),
    user_id: req.user.id,
    eventId: evt.id,
    gameCode: evt.id,
    gameType: 'sportsbook',
    eventTitle: `${evt.home} x ${evt.away}`,
    pick: pickKey,
    odd,
    stake: betVal,
    payout: 0,
    potentialReturn,
    status: 'OPEN',
    createdAt: new Date().toISOString()
  };
  mem.casinoRounds.unshift(ticket);
  await dataStore.pgQuery(
    `INSERT INTO public.casino_rounds (id, session_id, user_id, game_code, game_type, stake, payout, outcome_json) VALUES ($1, NULL, $2, $3, 'sportsbook', $4, 0, $5)`,
    [ticket.id, req.user.id, evt.id, betVal, JSON.stringify({ eventTitle: ticket.eventTitle, pick: pickKey, odd, potentialReturn })]
  );
  res.status(201).json(ticket);
});

module.exports = router;
