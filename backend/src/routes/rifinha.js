const crypto = require('node:crypto');
const router = require('express').Router();
const authMiddleware = require('../middleware/auth');
const dataStore = require('../services/dataStore');
const walletService = require('../services/walletService');
const caixaApiService = require('../services/caixaApiService');

router.get('/raffles', async (_req, res) => {
  const mem = dataStore.getMemoryStore();
  const pgRes = await dataStore.pgQuery(`SELECT * FROM public.rifas ORDER BY opening_date DESC`);
  if (pgRes?.rows?.length > 0 && !dataStore.isPoolPatched()) {
    const content = pgRes.rows.map((r) => ({
      raffleId: r.raffle_id,
      baseId: r.base_id,
      title: r.title,
      description: r.description,
      imageUrl: r.image_url,
      type: r.type,
      status: r.status,
      totalQuotas: Number(r.total_quotas),
      price: Number(r.price),
      awardValue: Number(r.award_value),
      winningQuota: r.winning_quota,
      isEnabled: true,
      executionDate: r.execution_date,
      openingDate: r.opening_date
    }));
    return res.json({
      content,
      page: { size: 50, number: 1, totalElements: content.length, totalPages: 1 }
    });
  }
  res.json({
    content: mem.rifas,
    page: { size: 50, number: 1, totalElements: mem.rifas.length, totalPages: 1 }
  });
});

router.get('/raffles/tickets/:raffleId', authMiddleware, async (req, res) => {
  const pgRes = await dataStore.pgQuery(
    `SELECT * FROM public.rifa_tickets WHERE raffle_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 200`,
    [req.params.raffleId, req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((t) => ({
      id: t.id,
      raffleId: t.raffle_id,
      user_id: t.user_id,
      ticketNumber: Number(t.ticket_number),
      formattedNumber: String(t.ticket_number).padStart(4, '0'),
      price: Number(t.price),
      status: t.status,
      award: Number(t.award || 0),
      createdAt: t.created_at
    })));
  }
  const mem = dataStore.getMemoryStore();
  const mine = mem.rifaTickets.filter(
    (t) => t.raffleId === req.params.raffleId && t.user_id === req.user.id
  );
  res.json(mine);
});

router.get('/raffles/:raffleId/tickets', (req, res) => {
  const mem = dataStore.getMemoryStore();
  const size = Math.min(200, Math.max(1, Number(req.query.size || 50)));
  const page = Math.max(1, Number(req.query.page || 1));
  const all = mem.rifaTickets.filter((t) => t.raffleId === req.params.raffleId);
  const start = (page - 1) * size;
  const content = all.slice(start, start + size);
  res.json({
    content,
    page: {
      size,
      number: page,
      totalElements: all.length,
      totalPages: Math.max(1, Math.ceil(all.length / size))
    }
  });
});

router.get('/raffles/:raffleId', async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const pgRes = await dataStore.pgQuery(
    `SELECT r.*,
            (SELECT COUNT(*)::int FROM public.rifa_tickets t WHERE t.raffle_id = r.raffle_id) AS sold_count
     FROM public.rifas r
     WHERE r.raffle_id = $1
     LIMIT 1`,
    [req.params.raffleId]
  );
  if (pgRes?.rows?.[0] && !dataStore.isPoolPatched()) {
    const r = pgRes.rows[0];
    const totalQuotas = Number(r.total_quotas);
    const soldCount = Number(r.sold_count || 0);
    return res.json({
      raffleId: r.raffle_id,
      baseId: r.base_id,
      title: r.title,
      description: r.description,
      imageUrl: r.image_url,
      type: r.type,
      status: r.status,
      totalQuotas,
      price: Number(r.price),
      awardValue: Number(r.award_value),
      winningQuota: r.winning_quota,
      result: r.winning_quota !== null && r.winning_quota !== undefined ? [{ quota: Number(r.winning_quota) }] : [],
      isEnabled: true,
      executionDate: r.execution_date,
      openingDate: r.opening_date,
      soldCount,
      remainingQuotas: Math.max(0, totalQuotas - soldCount)
    });
  }
  const raffle = mem.rifas.find((r) => r.raffleId === req.params.raffleId);
  if (!raffle) return res.status(404).json({ message: 'Rifa não encontrada.' });
  const soldCount = mem.rifaTickets.filter((t) => t.raffleId === raffle.raffleId).length;
  res.json({ ...raffle, soldCount, remainingQuotas: Math.max(0, raffle.totalQuotas - soldCount) });
});

router.post('/raffles', authMiddleware, async (req, res) => {
  const { idRaffle, raffleId, quantity } = req.body || {};
  const targetId = idRaffle || raffleId;
  const qty = Math.floor(Number(quantity));
  if (!targetId || !(qty > 0)) {
    return res.status(400).json({ message: 'Informe idRaffle e quantidade válida de cotas.' });
  }

  const mem = dataStore.getMemoryStore();
  const raffle = mem.rifas.find((r) => r.raffleId === targetId);
  if (!raffle) return res.status(404).json({ message: 'Rifa não encontrada.' });
  if (raffle.status !== 'OPEN' || !raffle.isEnabled) {
    return res.status(400).json({ message: 'Esta rifa já foi encerrada.' });
  }

  const takenSet = new Set(mem.rifaTickets.filter((t) => t.raffleId === targetId).map((t) => t.ticketNumber));
  if (takenSet.size + qty > raffle.totalQuotas) {
    return res.status(400).json({ message: 'Quantidade solicitada excede as cotas disponíveis.' });
  }

  const totalCost = walletService.round2(raffle.price * qty);
  try {
    await walletService.debitForWager(req.user.id, totalCost, {
      txType: 'compra_rifinha',
      description: `Compra ${qty} cota(s) Rifinha: ${raffle.title}`
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const digits = String(raffle.totalQuotas - 1).length;
  const newTickets = [];
  let cursor = takenSet.size;
  for (let i = 0; i < qty; i++) {
    while (takenSet.has(cursor)) cursor = (cursor + 1) % raffle.totalQuotas;
    takenSet.add(cursor);
    const ticket = {
      id: crypto.randomUUID(),
      raffleId: targetId,
      user_id: req.user.id,
      ticketNumber: cursor,
      formattedNumber: String(cursor).padStart(digits, '0'),
      price: raffle.price,
      status: 'ACTIVE',
      award: 0,
      createdAt: new Date().toISOString()
    };
    mem.rifaTickets.push(ticket);
    newTickets.push(ticket);
    await dataStore.pgQuery(
      `INSERT INTO public.rifa_tickets (id, raffle_id, user_id, ticket_number, price, status) VALUES ($1, $2, $3, $4, $5, 'ACTIVE') ON CONFLICT DO NOTHING`,
      [ticket.id, targetId, req.user.id, cursor, raffle.price]
    );
  }

  res.status(201).json({
    ok: true,
    raffleId: targetId,
    quantity: qty,
    totalPaid: totalCost,
    tickets: newTickets
  });
});

router.post('/raffles/:raffleId/draw', authMiddleware, async (req, res) => {
  const mem = dataStore.getMemoryStore();
  let raffle = mem.rifas.find((r) => r.raffleId === req.params.raffleId);

  const pgRaffleRes = await dataStore.pgQuery(
    `SELECT * FROM public.rifas WHERE raffle_id = $1 LIMIT 1`,
    [req.params.raffleId]
  );
  if (pgRaffleRes?.rows?.[0] && !dataStore.isPoolPatched()) {
    const r = pgRaffleRes.rows[0];
    if (raffle) {
      raffle.status = r.status;
      raffle.winningQuota = r.winning_quota;
      raffle.totalQuotas = Number(r.total_quotas || raffle.totalQuotas);
      raffle.awardValue = Number(r.award_value || raffle.awardValue);
    } else {
      raffle = {
        raffleId: r.raffle_id,
        baseId: r.base_id,
        title: r.title,
        description: r.description,
        imageUrl: r.image_url,
        type: r.type,
        status: r.status,
        totalQuotas: Number(r.total_quotas),
        price: Number(r.price),
        awardValue: Number(r.award_value),
        winningQuota: r.winning_quota,
        result: [],
        isEnabled: true
      };
      mem.rifas.push(raffle);
    }
  }

  if (!raffle) return res.status(404).json({ message: 'Rifa não encontrada.' });
  if (raffle.status === 'CLOSED') return res.status(400).json({ message: 'Rifa já sorteada.' });

  const pgTicketsRes = await dataStore.pgQuery(
    `SELECT * FROM public.rifa_tickets WHERE raffle_id = $1 ORDER BY ticket_number ASC`,
    [raffle.raffleId]
  );
  if (pgTicketsRes?.rows?.length > 0 && !dataStore.isPoolPatched()) {
    const digits = String(raffle.totalQuotas - 1).length;
    for (const t of pgTicketsRes.rows) {
      if (!mem.rifaTickets.some((m) => m.id === t.id)) {
        mem.rifaTickets.push({
          id: t.id,
          raffleId: t.raffle_id,
          user_id: t.user_id,
          ticketNumber: Number(t.ticket_number),
          formattedNumber: String(t.ticket_number).padStart(digits, '0'),
          price: Number(t.price),
          status: t.status,
          award: Number(t.award || 0),
          createdAt: t.created_at
        });
      }
    }
  }

  const tickets = mem.rifaTickets.filter((t) => t.raffleId === raffle.raffleId);
  let winningNumber;
  let federalMeta = null;

  if (req.body?.winningQuota !== undefined) {
    winningNumber = Number(req.body.winningQuota);
  } else if (req.body?.useFederal) {
    const fed = await caixaApiService.fetchCaixaModality('federal', {
      forceRefresh: true,
      fetchImpl: req.app?.locals?.caixaFetchImpl
    });
    const firstMilhar = fed.milhares?.[0] || '0000';
    winningNumber = parseInt(firstMilhar, 10) % raffle.totalQuotas;
    federalMeta = {
      concurso: fed.concurso,
      dataApuracao: fed.dataApuracao,
      bilhete1Premio: fed.bilhetesFederais?.[0] || firstMilhar,
      milhar1Premio: firstMilhar,
      fonte: fed.fonte
    };
  } else {
    winningNumber = tickets.length > 0
      ? tickets[crypto.randomInt(0, tickets.length)].ticketNumber
      : crypto.randomInt(0, raffle.totalQuotas);
  }

  raffle.status = 'CLOSED';
  raffle.winningQuota = winningNumber;
  raffle.federalConcurso = federalMeta?.concurso || null;
  raffle.fonte = federalMeta?.fonte || 'demo';
  raffle.result = [{ quota: winningNumber, ...(federalMeta || {}) }];

  await dataStore.pgQuery(
    `UPDATE public.rifas SET status = 'CLOSED', winning_quota = $2, federal_concurso = $3, fonte = $4, updated_at = NOW() WHERE raffle_id = $1`,
    [raffle.raffleId, winningNumber, raffle.federalConcurso, raffle.fonte]
  ).catch(() =>
    dataStore.pgQuery(
      `UPDATE public.rifas SET status = 'CLOSED', winning_quota = $2, updated_at = NOW() WHERE raffle_id = $1`,
      [raffle.raffleId, winningNumber]
    )
  );

  for (const t of tickets) {
    if (t.ticketNumber === winningNumber) {
      t.status = 'WON';
      t.award = raffle.awardValue;
    } else {
      t.status = 'LOST';
      t.award = 0;
    }
  }

  await dataStore.pgQuery(
    `UPDATE public.rifa_tickets
     SET status = CASE WHEN ticket_number = $2 THEN 'WON' ELSE 'LOST' END,
         award = CASE WHEN ticket_number = $2 THEN $3 ELSE 0 END
     WHERE raffle_id = $1`,
    [raffle.raffleId, winningNumber, raffle.awardValue]
  );

  const winnerTicket = tickets.find((t) => t.ticketNumber === winningNumber) || null;
  if (winnerTicket) {
    await walletService.adjustBalance(winnerTicket.user_id, {
      balanceType: 'PREMIO',
      delta: raffle.awardValue,
      txType: 'premio_rifinha',
      description: `Prêmio Rifinha #${winnerTicket.formattedNumber}`,
      idempotencyKey: `raffle_win_${raffle.raffleId}`
    });
  }

  res.json({ ok: true, raffle, winnerTicket });
});

module.exports = router;
