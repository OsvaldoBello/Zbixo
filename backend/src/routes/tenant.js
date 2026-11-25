const crypto = require('node:crypto');
const router = require('express').Router();
const dataStore = require('../services/dataStore');
const authMiddleware = require('../middleware/auth');

function mapTenantBaseRow(row, fallback) {
  if (!row) return fallback;
  return {
    ...fallback,
    idBase: Number(row.id_base ?? fallback.idBase),
    slug: row.slug || fallback.slug,
    domain: row.domain || fallback.domain,
    title: row.title || fallback.title,
    backgroundColor: row.background_color || fallback.backgroundColor,
    backgroundColorHome: row.background_color || fallback.backgroundColorHome,
    fontColor: row.font_color || fallback.fontColor,
    fontColorHome: row.font_color || fallback.fontColorHome,
    highlightColor: row.highlight_color || fallback.highlightColor,
    allow_cassino: Number(row.allow_cassino ?? fallback.allow_cassino),
    enable_cassino: Number(row.enable_cassino ?? fallback.enable_cassino),
    enable_farm: Number(row.enable_farm ?? fallback.enable_farm),
    enable_raffle: Number(row.enable_raffle ?? fallback.enable_raffle),
    enable_roulette: Number(row.enable_roulette ?? fallback.enable_roulette),
    enable_showball: Number(row.enable_showball ?? fallback.enable_showball),
    enable_sportsbook: Number(row.enable_sportsbook ?? fallback.enable_sportsbook),
    enable_cashout_tax: Number(row.enable_cashout_tax ?? fallback.enable_cashout_tax),
    cashout_tax: Number(row.cashout_tax ?? fallback.cashout_tax),
    minimum_recharge: Number(row.minimum_recharge ?? fallback.minimum_recharge),
    limit_withdraw_min: Number(row.limit_withdraw_min ?? fallback.limit_withdraw_min),
    limit_withdraw_max: Number(row.limit_withdraw_max ?? fallback.limit_withdraw_max),
    limit_withdraw_daily: Number(row.limit_withdraw_daily ?? fallback.limit_withdraw_daily),
    limit_qtd_withdraw_daily: Number(row.limit_qtd_withdraw_daily ?? fallback.limit_qtd_withdraw_daily),
    link_support: row.link_support || fallback.link_support,
    collector: row.config_json?.collector || fallback.collector
  };
}

router.get('/base/slug/:slug', async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const pgRes = await dataStore.pgQuery(
    `SELECT * FROM public.tenant_bases WHERE slug = $1 LIMIT 1`,
    [req.params.slug]
  );
  if (pgRes?.rows?.[0] && !dataStore.isPoolPatched()) {
    return res.json(mapTenantBaseRow(pgRes.rows[0], mem.tenantBase));
  }
  if (req.params.slug !== mem.tenantBase.slug) {
    return res.status(404).json({ message: 'Base não encontrada.' });
  }
  res.json(mem.tenantBase);
});

router.get('/base/domain/:domain', async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const pgRes = await dataStore.pgQuery(
    `SELECT * FROM public.tenant_bases WHERE domain = $1 OR $1 ILIKE '%' || domain || '%' LIMIT 1`,
    [req.params.domain]
  );
  if (pgRes?.rows?.[0] && !dataStore.isPoolPatched()) {
    return res.json(mapTenantBaseRow(pgRes.rows[0], mem.tenantBase));
  }
  if (!req.params.domain.includes('mega-bixo')) {
    return res.status(404).json({ message: 'Base não encontrada.' });
  }
  res.json(mem.tenantBase);
});

router.get('/collector-data/:ref/base/:slug', async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const pgRes = await dataStore.pgQuery(
    `SELECT config_json FROM public.tenant_bases WHERE slug = $1 LIMIT 1`,
    [req.params.slug]
  );
  const collector = pgRes?.rows?.[0]?.config_json?.collector || mem.tenantBase.collector;
  res.json({
    whatsapp: collector.whatsapp,
    fullName: collector.fullName,
    fbPixel: null,
    gtmId: null
  });
});

router.get('/promocoes/ofertas', async (_req, res) => {
  const pgRes = await dataStore.pgQuery(
    `SELECT id, title, description, bonus_percent, min_deposit, active, starts_at, ends_at
     FROM public.promocoes_ofertas
     WHERE active = TRUE
     ORDER BY created_at DESC`
  );
  if (pgRes?.rows?.length > 0 && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      bonus_percent: Number(p.bonus_percent || 0),
      min_deposit: Number(p.min_deposit || 0),
      active: Boolean(p.active)
    })));
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.promocoes.filter((p) => p.active));
});

router.get('/notifications', authMiddleware, async (req, res) => {
  const pgRes = await dataStore.pgQuery(
    `SELECT id, user_id, title, body, read_at, created_at
     FROM public.user_notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.user.id]
  );
  if (pgRes?.rows && !dataStore.isPoolPatched()) {
    return res.json(pgRes.rows);
  }
  const mem = dataStore.getMemoryStore();
  res.json(mem.notifications.filter((n) => n.user_id === req.user.id));
});

router.post('/push/subscription', async (req, res) => {
  const mem = dataStore.getMemoryStore();
  const sub = { id: crypto.randomUUID(), ...req.body, createdAt: new Date().toISOString() };
  mem.pushSubscriptions.push(sub);
  if (sub.endpoint) {
    await dataStore.pgQuery(
      `INSERT INTO public.push_subscriptions (id, user_id, endpoint, keys_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (endpoint) DO UPDATE SET keys_json = EXCLUDED.keys_json`,
      [sub.id, req.user?.id || null, String(sub.endpoint), JSON.stringify(sub.keys || {})]
    );
  }
  res.status(201).json({ ok: true, id: sub.id });
});

module.exports = router;
