-- ZBIXO Complete Platform Schema Migration (Phase 5)
-- Target Supabase Project: zboazezxqkieryaasyuc
-- Apply in Supabase SQL Editor AFTER 20261116000001_init_zbixo_schema.sql and 20261117000001_sync_live_megabixo_catalog.sql
-- Compliant with Supabase Postgres Best Practices: NUMERIC(14,2), FK indexes, (SELECT auth.uid()) RLS, atomic FOR UPDATE ledger

BEGIN;

-- ============================================================
-- 1. EXTENSIONS TO CORE TABLES
-- ============================================================
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS saldo_premio NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS email VARCHAR(180),
  ADD COLUMN IF NOT EXISTS email_confirmado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS email_pendente VARCHAR(180),
  ADD COLUMN IF NOT EXISTS pix_key VARCHAR(180),
  ADD COLUMN IF NOT EXISTS pix_type VARCHAR(30),
  ADD COLUMN IF NOT EXISTS slug_friend VARCHAR(24) UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS kyc_status VARCHAR(30) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS kyc_validated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS milhar_gift_balance INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.apostas
  ADD COLUMN IF NOT EXISTS codigo_pule BIGINT,
  ADD COLUMN IF NOT EXISTS game_code VARCHAR(30) NOT NULL DEFAULT 'LOTERIAS',
  ADD COLUMN IF NOT EXISTS sorte_extra BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_canceled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS canceled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS loteria_hour_id VARCHAR(40),
  ADD COLUMN IF NOT EXISTS execution_date DATE;

ALTER TABLE public.transacoes
  ADD COLUMN IF NOT EXISTS balance_type VARCHAR(20) NOT NULL DEFAULT 'SALDO',
  ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120) UNIQUE,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_users_slug_friend ON public.users(slug_friend);
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON public.users(referred_by);
CREATE INDEX IF NOT EXISTS idx_apostas_user_data ON public.apostas(user_id, data_aposta DESC);
CREATE INDEX IF NOT EXISTS idx_apostas_exec_date ON public.apostas(execution_date, loteria_slug, horario_codigo);

-- ============================================================
-- 2. TENANT, AUTH, KYC, NOTIFICATIONS & PROMOS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.tenant_bases (
  id_base INT PRIMARY KEY,
  slug VARCHAR(60) UNIQUE NOT NULL,
  domain VARCHAR(120) UNIQUE NOT NULL,
  title VARCHAR(100) NOT NULL DEFAULT 'MEGABIXO',
  background_color VARCHAR(20) NOT NULL DEFAULT '#000000',
  highlight_color VARCHAR(20) NOT NULL DEFAULT '#c9a058',
  font_color VARCHAR(20) NOT NULL DEFAULT '#ffffff',
  allow_cassino INT NOT NULL DEFAULT 1,
  enable_cassino INT NOT NULL DEFAULT 1,
  enable_farm INT NOT NULL DEFAULT 1,
  enable_raffle INT NOT NULL DEFAULT 1,
  enable_roulette INT NOT NULL DEFAULT 1,
  enable_showball INT NOT NULL DEFAULT 1,
  enable_sportsbook INT NOT NULL DEFAULT 1,
  enable_cashout_tax INT NOT NULL DEFAULT 1,
  cashout_tax NUMERIC(6,4) NOT NULL DEFAULT 0.0000,
  minimum_recharge NUMERIC(14,2) NOT NULL DEFAULT 1.00,
  limit_withdraw_min NUMERIC(14,2) NOT NULL DEFAULT 20.00,
  limit_withdraw_max NUMERIC(14,2) NOT NULL DEFAULT 5000.00,
  limit_withdraw_daily NUMERIC(14,2) NOT NULL DEFAULT 20000.00,
  limit_qtd_withdraw_daily INT NOT NULL DEFAULT 20,
  link_support TEXT,
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.auth_refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  email VARCHAR(180) NOT NULL,
  token_code VARCHAR(12) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kyc_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  cpf VARCHAR(14) NOT NULL,
  birth_date DATE,
  phone VARCHAR(30),
  status VARCHAR(30) NOT NULL DEFAULT 'validated',
  validated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.promocoes_ofertas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  bonus_percent NUMERIC(6,2) NOT NULL DEFAULT 0.00,
  min_deposit NUMERIC(14,2) NOT NULL DEFAULT 10.00,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  keys_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. FAZENDINHA & RIFINHA
-- ============================================================
CREATE TABLE IF NOT EXISTS public.fazendinha_pools (
  id_farm UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_lottery VARCHAR(40) NOT NULL,
  id_base INT NOT NULL DEFAULT 8,
  title VARCHAR(120) NOT NULL,
  type VARCHAR(20) NOT NULL CHECK (type IN ('GRUPO', 'DEZENA', 'CENTENA', 'MILHAR')),
  price NUMERIC(14,2) NOT NULL,
  award NUMERIC(14,2) NOT NULL,
  lock_time VARCHAR(10) NOT NULL DEFAULT '21:15',
  execution_date DATE NOT NULL DEFAULT CURRENT_DATE,
  used_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  disabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fazendinha_apostas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  id_farm UUID NOT NULL REFERENCES public.fazendinha_pools(id_farm) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  palpites JSONB NOT NULL,
  total_valor NUMERIC(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ativa',
  premio_ganho NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  execution_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rifas (
  raffle_id VARCHAR(64) PRIMARY KEY,
  base_id VARCHAR(20) NOT NULL DEFAULT '8',
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  type VARCHAR(30) NOT NULL DEFAULT 'CEM_MIL',
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  total_quotas INT NOT NULL DEFAULT 100000,
  price NUMERIC(14,2) NOT NULL,
  award_value NUMERIC(14,2) NOT NULL DEFAULT 10000.00,
  winning_quota INT,
  execution_date TIMESTAMPTZ,
  opening_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rifa_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id VARCHAR(64) NOT NULL REFERENCES public.rifas(raffle_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  ticket_number INT NOT NULL,
  price NUMERIC(14,2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  award NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(raffle_id, ticket_number)
);

-- ============================================================
-- 4. JOGOS INSTANTÂNEOS (RASPADINHA & ROLETINHA)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.raspadinha_saldos (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.raspadinha_jogadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 1.00,
  grid_json JSONB NOT NULL,
  matched_symbol VARCHAR(60),
  prize_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.roletinha_jogadas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  bet_type VARCHAR(20) NOT NULL CHECK (bet_type IN ('PAR', 'IMPAR', 'ZEBRA')),
  stake NUMERIC(14,2) NOT NULL,
  result_number INT NOT NULL,
  result_animal VARCHAR(60) NOT NULL,
  multiplier NUMERIC(8,2) NOT NULL,
  prize_amount NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. CASSINO, SHOWBALL & SPORTSBOOK
-- ============================================================
CREATE TABLE IF NOT EXISTS public.casino_games (
  game_code VARCHAR(64) PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL,
  vendor_code VARCHAR(30) NOT NULL,
  vendor_name VARCHAR(80) NOT NULL,
  image_url TEXT,
  rtp NUMERIC(5,2) NOT NULL DEFAULT 96.00,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.casino_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  game_code VARCHAR(64) NOT NULL,
  game_type VARCHAR(20) NOT NULL DEFAULT 'casino' CHECK (game_type IN ('casino', 'showball', 'sportsbook')),
  platform VARCHAR(20) NOT NULL DEFAULT 'web',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'terminated')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.casino_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.casino_sessions(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  game_code VARCHAR(64) NOT NULL,
  game_type VARCHAR(20) NOT NULL DEFAULT 'casino' CHECK (game_type IN ('casino', 'showball', 'sportsbook')),
  stake NUMERIC(14,2) NOT NULL,
  payout NUMERIC(14,2) NOT NULL DEFAULT 0.00,
  outcome_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 6. AUXILIARES & PIX CHARGES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.horoscopos (
  sign VARCHAR(30) PRIMARY KEY,
  draw_date DATE NOT NULL DEFAULT CURRENT_DATE,
  lucky_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  bicho_grupo INT NOT NULL,
  bicho_nome VARCHAR(40) NOT NULL,
  description TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.milhar_brinde_sorteios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  aposta_id UUID REFERENCES public.apostas(id) ON DELETE SET NULL,
  numero VARCHAR(10) NOT NULL,
  loteria VARCHAR(80) NOT NULL,
  modalidade VARCHAR(60) NOT NULL DEFAULT 'MILHAR',
  colocacao VARCHAR(40) NOT NULL DEFAULT '1/10 PRÊMIO',
  award NUMERIC(14,2) NOT NULL DEFAULT 1000.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pix_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL,
  account VARCHAR(20) NOT NULL DEFAULT 'JB',
  qr_code TEXT NOT NULL,
  copia_cola TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'EXPIRED', 'CANCELED')),
  external_id VARCHAR(120) UNIQUE,
  idempotency_key VARCHAR(120) UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 7. INDEXES ON ALL FKs & QUERY FILTERS
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON public.auth_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user ON public.email_verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_kyc_validations_user ON public.kyc_validations(user_id);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON public.user_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_fazendinha_pools_date ON public.fazendinha_pools(execution_date, type);
CREATE INDEX IF NOT EXISTS idx_fazendinha_apostas_user ON public.fazendinha_apostas(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fazendinha_apostas_farm ON public.fazendinha_apostas(id_farm);
CREATE INDEX IF NOT EXISTS idx_rifa_tickets_raffle ON public.rifa_tickets(raffle_id, ticket_number);
CREATE INDEX IF NOT EXISTS idx_rifa_tickets_user ON public.rifa_tickets(user_id, raffle_id);
CREATE INDEX IF NOT EXISTS idx_raspadinha_jogadas_user ON public.raspadinha_jogadas(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_roletinha_jogadas_user ON public.roletinha_jogadas(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_casino_sessions_user ON public.casino_sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_casino_rounds_user ON public.casino_rounds(user_id, game_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_milhar_brinde_user ON public.milhar_brinde_sorteios(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pix_charges_user ON public.pix_charges(user_id, status, created_at DESC);

-- ============================================================
-- 8. ROW-LEVEL SECURITY (RLS) WITH (SELECT auth.uid())
-- ============================================================
ALTER TABLE public.tenant_bases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyc_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promocoes_ofertas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fazendinha_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fazendinha_apostas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rifas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rifa_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raspadinha_saldos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raspadinha_jogadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roletinha_jogadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.casino_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.casino_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.casino_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horoscopos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milhar_brinde_sorteios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_charges ENABLE ROW LEVEL SECURITY;

-- Public read-only catalogs
DO $$
DECLARE
  cat_tbl TEXT;
BEGIN
  FOREACH cat_tbl IN ARRAY ARRAY['tenant_bases', 'promocoes_ofertas', 'fazendinha_pools', 'rifas', 'casino_games', 'horoscopos']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS public_read_%s ON public.%I', cat_tbl, cat_tbl);
    EXECUTE format('CREATE POLICY public_read_%s ON public.%I FOR SELECT USING (true)', cat_tbl, cat_tbl);
  END LOOP;
END $$;

-- User-owned tables (SELECT auth.uid()) = user_id
DO $$
DECLARE
  usr_tbl TEXT;
BEGIN
  FOREACH usr_tbl IN ARRAY ARRAY[
    'auth_refresh_tokens', 'email_verifications', 'kyc_validations',
    'user_notifications', 'push_subscriptions', 'fazendinha_apostas',
    'rifa_tickets', 'raspadinha_saldos', 'raspadinha_jogadas',
    'roletinha_jogadas', 'casino_sessions', 'casino_rounds',
    'milhar_brinde_sorteios', 'pix_charges'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS owner_select_%s ON public.%I', usr_tbl, usr_tbl);
    EXECUTE format('CREATE POLICY owner_select_%s ON public.%I FOR SELECT USING ((SELECT auth.uid()) = user_id)', usr_tbl, usr_tbl);
    EXECUTE format('DROP POLICY IF EXISTS owner_insert_%s ON public.%I', usr_tbl, usr_tbl);
    EXECUTE format('CREATE POLICY owner_insert_%s ON public.%I FOR INSERT WITH CHECK ((SELECT auth.uid()) = user_id)', usr_tbl, usr_tbl);
  END LOOP;
END $$;

-- ============================================================
-- 9. ATOMIC WALLET LEDGER FUNCTION (FOR UPDATE + IDEMPOTENCY)
-- ============================================================
CREATE OR REPLACE FUNCTION public.zbixo_adjust_wallet_balance(
  p_user_id UUID,
  p_balance_type TEXT,
  p_delta NUMERIC,
  p_tx_type TEXT,
  p_desc TEXT,
  p_idempotency_key TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE(new_saldo NUMERIC, new_premio NUMERIC, new_bonus NUMERIC, tx_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user RECORD;
  v_tx_id UUID;
BEGIN
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_tx_id FROM public.transacoes WHERE idempotency_key = p_idempotency_key LIMIT 1;
    IF v_tx_id IS NOT NULL THEN
      SELECT saldo, saldo_premio, saldo_bonus INTO v_user FROM public.users WHERE id = p_user_id;
      RETURN QUERY SELECT v_user.saldo, v_user.saldo_premio, v_user.saldo_bonus, v_tx_id;
      RETURN;
    END IF;
  END IF;

  SELECT saldo, saldo_premio, saldo_bonus INTO v_user
  FROM public.users
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF UPPER(p_balance_type) = 'PREMIO' THEN
    IF (v_user.saldo_premio + p_delta) < 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_PREMIO';
    END IF;
    UPDATE public.users SET saldo_premio = saldo_premio + p_delta, updated_at = NOW() WHERE id = p_user_id;
  ELSIF UPPER(p_balance_type) = 'BONUS' THEN
    IF (v_user.saldo_bonus + p_delta) < 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_BONUS';
    END IF;
    UPDATE public.users SET saldo_bonus = saldo_bonus + p_delta, updated_at = NOW() WHERE id = p_user_id;
  ELSE
    IF (v_user.saldo + p_delta) < 0 THEN
      RAISE EXCEPTION 'INSUFFICIENT_SALDO';
    END IF;
    UPDATE public.users SET saldo = saldo + p_delta, updated_at = NOW() WHERE id = p_user_id;
  END IF;

  INSERT INTO public.transacoes (user_id, tipo, valor, status, descricao, balance_type, idempotency_key, metadata)
  VALUES (p_user_id, p_tx_type, ABS(p_delta), 'concluido', p_desc, UPPER(p_balance_type), p_idempotency_key, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_tx_id;

  SELECT saldo, saldo_premio, saldo_bonus INTO v_user FROM public.users WHERE id = p_user_id;
  RETURN QUERY SELECT v_user.saldo, v_user.saldo_premio, v_user.saldo_bonus, v_tx_id;
END;
$$;

-- ============================================================
-- 10. COMPLETE SEEDS (TENANT, CASINO GAMES, RIFAS, FAZENDINHA, PROMOS, HORÓSCOPO)
-- ============================================================
INSERT INTO public.tenant_bases (
  id_base, slug, domain, title, minimum_recharge, limit_withdraw_min, limit_withdraw_max,
  limit_withdraw_daily, limit_qtd_withdraw_daily, cashout_tax, enable_cashout_tax, link_support
) VALUES (
  8, 'megabixo', 'mega-bixo.com', 'MEGABIXO', 1.00, 20.00, 5000.00,
  20000.00, 20, 0.0000, 1, 'https://wa.me/5551981070610'
)
ON CONFLICT (id_base) DO UPDATE SET
  slug = EXCLUDED.slug,
  domain = EXCLUDED.domain,
  minimum_recharge = EXCLUDED.minimum_recharge,
  limit_withdraw_min = EXCLUDED.limit_withdraw_min,
  limit_withdraw_max = EXCLUDED.limit_withdraw_max,
  limit_withdraw_daily = EXCLUDED.limit_withdraw_daily,
  limit_qtd_withdraw_daily = EXCLUDED.limit_qtd_withdraw_daily;

INSERT INTO public.casino_games (game_code, name, category, vendor_code, vendor_name, image_url) VALUES
  ('TD_74', 'Mega Pescaria', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_74.png'),
  ('TD_82', 'Pescaria Feliz', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_82.png'),
  ('CQ9_133', 'Boa Sorte M', 'Caça-níqueis', 'CQ9', 'CQ9', 'https://trendytreasures.art/game/CQ9/Slots/CQ9_133.png'),
  ('TD_289', 'Rei do Oceano Jackpot', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_289.png'),
  ('PGS_1543462', 'Coelhinho da Sorte', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1543462.png'),
  ('PGS_126', 'Tigrinho', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_126.png'),
  ('TD_42', 'Magnata dos Dinossauros', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_42.png'),
  ('TD_20', 'Pescaria Explosiva', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_20.png'),
  ('TD_60', 'Fortuna do Dragão', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_60.png'),
  ('PGS_98', 'Touro da Sorte', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_98.png'),
  ('PGS_1695365', 'Dragãozinho da Sorte', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1695365.png'),
  ('TD_119', 'Pescaria das Estrelas', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_119.png'),
  ('TD_71', 'Lenda Explosiva', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_71.png'),
  ('TD_212', 'Magnata dos Dinossauros II', 'Pescaria', 'TD', 'Tada', 'https://trendytreasures.art/game/TD/FISH/TD_212.png'),
  ('PGS_1799745', 'A Fortuna do Sr. Tesouro', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1799745.png'),
  ('PGS_1492288', 'Vitórias da Pinhata', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1492288.png'),
  ('SPB_aviator', 'Aviãozinho', 'Minijogos', 'SPB', 'Spribe', 'https://trendytreasures.art/game/SPB/MINI/SPB_aviator.png'),
  ('PGS_68', 'Ratinho da Sorte', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_68.png'),
  ('PGS_1879752', 'Cobrinha da Sorte', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1879752.png'),
  ('PGS_1402846', 'Fortuna de Midas', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1402846.png'),
  ('JDB_7_7003', 'Pescaria do Cai Shen', 'Pescaria', 'JDB', 'JDB', 'https://trendytreasures.art/game/JDB/FISH/JDB_7_7003.png'),
  ('PGS_1682240', 'Mania do Dinheiro', 'Caça-níqueis', 'PGS', 'PG Soft', 'https://trendytreasures.art/game/PGS/Slots/PGS_1682240.png'),
  ('PP_vs9aztecgemsdx', 'Joias Astecas Deluxe', 'Caça-níqueis', 'PP', 'Pragmatic Play', 'https://trendytreasures.art/game/PP/Slots/PP_vs9aztecgemsdx.png'),
  ('CPG_2_1700051', 'Pergaminho Mágico', 'Caça-níqueis', 'CPG', 'CP Games', 'https://trendytreasures.art/game/CPG/Slots/CPG_2_1700051.png')
ON CONFLICT (game_code) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  vendor_code = EXCLUDED.vendor_code,
  vendor_name = EXCLUDED.vendor_name,
  image_url = EXCLUDED.image_url;

INSERT INTO public.rifas (raffle_id, base_id, title, description, type, status, total_quotas, price, award_value) VALUES
  ('rf_zbixo_2026_open', '8', 'Rifinha ZBIXO Especial — R$ 5.000,00', '10.000 cotas a R$ 0,50 com sorteio pela Federal!', 'DEZ_MIL', 'OPEN', 10000, 0.50, 5000.00),
  ('6a47b89285e6095b8929866d', '8', 'A sorte é para quem acredita!!', 'Número de cotas: 100mil | Valor da cota: R$ 0,25 | Premiação: R$ 10.000,00', 'CEM_MIL', 'CLOSED', 100000, 0.25, 10000.00)
ON CONFLICT (raffle_id) DO UPDATE SET
  title = EXCLUDED.title,
  status = EXCLUDED.status,
  price = EXCLUDED.price,
  award_value = EXCLUDED.award_value;

INSERT INTO public.promocoes_ofertas (id, title, description, bonus_percent, min_deposit, active) VALUES
  ('11111111-1111-1111-1111-111111111101', 'Bônus Recarga PIX 10%', 'Ganhe 10% de bônus extras na recarga PIX acima de R$ 20,00.', 10.00, 20.00, TRUE),
  ('11111111-1111-1111-1111-111111111102', 'Milhar Brinde Ativa', 'A cada pule elegível de Loterias concorra automaticamente ao Milhar Brinde de R$ 1.000,00.', 0.00, 1.00, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.horoscopos (sign, lucky_numbers, bicho_grupo, bicho_nome, description) VALUES
  ('aries', '["12","24","36","48","05"]', 1, 'Avestruz', 'Dia favorável para tomar iniciativa e apostar com estratégia nos primeiros horários.'),
  ('touro', '["09","17","31","44","78"]', 2, 'Águia', 'Estabilidade e foco nos números que você acompanha há mais tempo.'),
  ('gemeos', '["04","15","28","52","63"]', 3, 'Burro', 'Boas conversas podem render palpites certeiros de dezenas.'),
  ('cancer', '["02","19","33","57","81"]', 4, 'Borboleta', 'Intuição em alta hoje para palpites ligados à família e sonhos.'),
  ('leao', '["08","21","42","66","90"]', 5, 'Cachorro', 'Confiança e ousadia favorecem centenas e milhares diretas.'),
  ('virgem', '["11","23","39","54","72"]', 6, 'Cabra', 'Organização e análise dos atrasados podem destacar boas oportunidades.'),
  ('libra', '["06","18","29","45","69"]', 7, 'Carneiro', 'Equilíbrio entre cautela e ousadia nas combinações de duque e terno.'),
  ('escorpiao', '["07","13","37","59","84"]', 8, 'Camelo', 'Instinto afiado para perceber padrões repetidos nos sorteios.'),
  ('sagitario', '["10","25","41","62","95"]', 9, 'Cobra', 'Energia expansiva favorece apostas combinadas e Sorte Extra.'),
  ('capricornio', '["03","16","34","51","77"]', 10, 'Coelho', 'Disciplina e gestão do saldo garantem consistência ao longo do dia.'),
  ('aquario', '["14","26","47","68","88"]', 11, 'Cavalo', 'Ideias diferentes podem trazer combinações inesperadas de sucesso.'),
  ('peixes', '["01","20","38","55","99"]', 12, 'Elefante', 'Sensibilidade e sonhos trazem sinais claros de grupo e dezena.')
ON CONFLICT (sign) DO NOTHING;

COMMIT;
