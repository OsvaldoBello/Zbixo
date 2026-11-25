-- ZBIXO / MegaBixo Supabase Schema Migration
-- Includes all 10 tables, NUMERIC precision, FK indexes, and Row-Level Security (RLS)

-- 1. USERS
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome VARCHAR(150) NOT NULL,
  cpf VARCHAR(11) UNIQUE NOT NULL,
  whatsapp VARCHAR(20),
  data_nascimento DATE NOT NULL,
  senha_hash VARCHAR(255) NOT NULL,
  unidade VARCHAR(10) UNIQUE NOT NULL,
  codigo VARCHAR(7) NOT NULL,
  saldo NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  saldo_bonus NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  must_reset_password BOOLEAN NOT NULL DEFAULT FALSE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. LOTERIAS
CREATE TABLE IF NOT EXISTS public.loterias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(50) UNIQUE NOT NULL,
  nome VARCHAR(100) NOT NULL,
  uf VARCHAR(5),
  tipo VARCHAR(30) NOT NULL DEFAULT 'tradicional',
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. HORARIOS_EXTRACAO
CREATE TABLE IF NOT EXISTS public.horarios_extracao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loteria_id UUID NOT NULL REFERENCES public.loterias(id) ON DELETE CASCADE,
  codigo VARCHAR(50) UNIQUE NOT NULL,
  nome VARCHAR(100) NOT NULL,
  hora_sorteio TIME NOT NULL,
  hora_fechamento TIME NOT NULL,
  dias_semana INT[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  ativo BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. MODALIDADES
CREATE TABLE IF NOT EXISTS public.modalidades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(50) UNIQUE NOT NULL,
  codigo VARCHAR(20),
  categoria VARCHAR(30) NOT NULL,
  nome VARCHAR(100) NOT NULL,
  multiplicador NUMERIC(12,2) NOT NULL,
  digitos_por_palpite INT NOT NULL DEFAULT 2,
  qtd_palpites_min INT NOT NULL DEFAULT 1,
  qtd_palpites_max INT NOT NULL DEFAULT 1,
  numero_min INT DEFAULT 0,
  numero_max INT DEFAULT 99,
  separador VARCHAR(5) DEFAULT '',
  aceita_invertida BOOLEAN NOT NULL DEFAULT FALSE,
  valor_minimo NUMERIC(10,2) NOT NULL DEFAULT 0.10,
  valor_maximo NUMERIC(10,2) NOT NULL DEFAULT 1000.00,
  limite_risco NUMERIC(12,2) NOT NULL DEFAULT 50000.00,
  regras JSONB NOT NULL DEFAULT '{}'::jsonb,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ordem INT NOT NULL DEFAULT 0
);

-- 5. COLOCACOES
CREATE TABLE IF NOT EXISTS public.colocacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(30) UNIQUE NOT NULL,
  nome VARCHAR(50) NOT NULL,
  premio_inicio INT NOT NULL,
  premio_fim INT NOT NULL,
  divisor NUMERIC(8,4) NOT NULL DEFAULT 1.0000,
  fator NUMERIC(8,4) NOT NULL DEFAULT 1.0000,
  ordem INT NOT NULL DEFAULT 0,
  ativo BOOLEAN NOT NULL DEFAULT TRUE
);

-- 6. MODALIDADE_COLOCACOES (payment_table & limits)
CREATE TABLE IF NOT EXISTS public.modalidade_colocacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modalidade_id UUID NOT NULL REFERENCES public.modalidades(id) ON DELETE CASCADE,
  colocacao_id UUID NOT NULL REFERENCES public.colocacoes(id) ON DELETE CASCADE,
  cotacao NUMERIC(12,2) NOT NULL,
  limite_aposta NUMERIC(10,2) NOT NULL DEFAULT 500.00,
  premio_maximo NUMERIC(12,2) NOT NULL DEFAULT 50000.00,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE(modalidade_id, colocacao_id)
);

-- 7. APOSTAS (Pules)
CREATE TABLE IF NOT EXISTS public.apostas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo VARCHAR(10) UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tipo VARCHAR(30) NOT NULL,
  descricao TEXT,
  modalidade VARCHAR(50),
  colocacao VARCHAR(50),
  palpites JSONB,
  valor NUMERIC(10,2) NOT NULL,
  multiplicador NUMERIC(12,2),
  fator_colocacao NUMERIC(8,4) NOT NULL DEFAULT 1.0000,
  premio NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'ativa',
  data_sorteio DATE,
  loteria_slug VARCHAR(50),
  horario_codigo VARCHAR(50),
  modo_valor VARCHAR(20) NOT NULL DEFAULT 'cada',
  data_aposta TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  data_resultado TIMESTAMPTZ
);

-- 8. APOSTA_ITENS
CREATE TABLE IF NOT EXISTS public.aposta_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aposta_id UUID NOT NULL REFERENCES public.apostas(id) ON DELETE CASCADE,
  modalidade_id UUID REFERENCES public.modalidades(id) ON DELETE SET NULL,
  colocacao_id UUID REFERENCES public.colocacoes(id) ON DELETE SET NULL,
  horario_id UUID REFERENCES public.horarios_extracao(id) ON DELETE SET NULL,
  modalidade_slug VARCHAR(50),
  colocacao_slug VARCHAR(30),
  palpite TEXT NOT NULL,
  modo_valor VARCHAR(20) NOT NULL DEFAULT 'cada',
  valor_unitario NUMERIC(10,2) NOT NULL,
  valor_total NUMERIC(10,2) NOT NULL,
  cotacao NUMERIC(12,2) NOT NULL DEFAULT 1.00,
  premio_estimado NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. RESULTADOS
CREATE TABLE IF NOT EXISTS public.resultados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loteria VARCHAR(50) NOT NULL,
  horario_codigo VARCHAR(50),
  data DATE NOT NULL,
  hora VARCHAR(10),
  premios JSONB NOT NULL DEFAULT '[]'::jsonb,
  numeros JSONB,
  grupos JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(loteria, data, hora)
);

-- 10. TRANSACOES
CREATE TABLE IF NOT EXISTS public.transacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tipo VARCHAR(20) NOT NULL,
  valor NUMERIC(12,2) NOT NULL,
  taxa NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(20) NOT NULL DEFAULT 'pendente',
  stripe_payment_intent_id VARCHAR(100),
  stripe_charge_id VARCHAR(100),
  chave_pix VARCHAR(150),
  tipo_chave VARCHAR(30),
  descricao TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- IDEMPOTENT COLUMN ADDITIONS FOR PRE-EXISTING DATABASES
ALTER TABLE public.modalidades ADD COLUMN IF NOT EXISTS codigo VARCHAR(20);
ALTER TABLE public.apostas ADD COLUMN IF NOT EXISTS data_sorteio DATE;
ALTER TABLE public.apostas ADD COLUMN IF NOT EXISTS loteria_slug VARCHAR(50);
ALTER TABLE public.apostas ADD COLUMN IF NOT EXISTS horario_codigo VARCHAR(50);
ALTER TABLE public.apostas ADD COLUMN IF NOT EXISTS modo_valor VARCHAR(20) NOT NULL DEFAULT 'cada';
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS horario_codigo VARCHAR(50);
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS premios JSONB NOT NULL DEFAULT '[]'::jsonb;

-- FOREIGN KEY & QUERY INDEXES
CREATE INDEX IF NOT EXISTS idx_horarios_extracao_loteria_id ON public.horarios_extracao(loteria_id);
CREATE INDEX IF NOT EXISTS idx_modalidade_colocacoes_modalidade_id ON public.modalidade_colocacoes(modalidade_id);
CREATE INDEX IF NOT EXISTS idx_modalidade_colocacoes_colocacao_id ON public.modalidade_colocacoes(colocacao_id);
CREATE INDEX IF NOT EXISTS idx_apostas_user_id ON public.apostas(user_id);
CREATE INDEX IF NOT EXISTS idx_apostas_data_sorteio ON public.apostas(data_sorteio);
CREATE INDEX IF NOT EXISTS idx_aposta_itens_aposta_id ON public.aposta_itens(aposta_id);
CREATE INDEX IF NOT EXISTS idx_aposta_itens_modalidade_id ON public.aposta_itens(modalidade_id);
CREATE INDEX IF NOT EXISTS idx_aposta_itens_colocacao_id ON public.aposta_itens(colocacao_id);
CREATE INDEX IF NOT EXISTS idx_aposta_itens_horario_id ON public.aposta_itens(horario_id);
CREATE INDEX IF NOT EXISTS idx_transacoes_user_id ON public.transacoes(user_id);
CREATE INDEX IF NOT EXISTS idx_transacoes_stripe ON public.transacoes(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_resultados_data_loteria ON public.resultados(data, loteria);
CREATE INDEX IF NOT EXISTS idx_modalidades_categoria ON public.modalidades(categoria, ativo);

-- ROW LEVEL SECURITY (RLS) ON ALL PUBLIC TABLES
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loterias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.horarios_extracao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modalidades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.colocacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modalidade_colocacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apostas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aposta_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resultados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transacoes ENABLE ROW LEVEL SECURITY;

-- POLICIES: PUBLIC READ-ONLY CATALOGS & RESULTS
DROP POLICY IF EXISTS "loterias_public_select" ON public.loterias;
CREATE POLICY "loterias_public_select" ON public.loterias
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "horarios_extracao_public_select" ON public.horarios_extracao;
CREATE POLICY "horarios_extracao_public_select" ON public.horarios_extracao
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "modalidades_public_select" ON public.modalidades;
CREATE POLICY "modalidades_public_select" ON public.modalidades
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "colocacoes_public_select" ON public.colocacoes;
CREATE POLICY "colocacoes_public_select" ON public.colocacoes
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "modalidade_colocacoes_public_select" ON public.modalidade_colocacoes;
CREATE POLICY "modalidade_colocacoes_public_select" ON public.modalidade_colocacoes
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "resultados_public_select" ON public.resultados;
CREATE POLICY "resultados_public_select" ON public.resultados
  FOR SELECT TO anon, authenticated USING (true);

-- POLICIES: USER-SCOPED TABLES
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "apostas_select_own" ON public.apostas;
CREATE POLICY "apostas_select_own" ON public.apostas
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "apostas_insert_own" ON public.apostas;
CREATE POLICY "apostas_insert_own" ON public.apostas
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "aposta_itens_select_own" ON public.aposta_itens;
CREATE POLICY "aposta_itens_select_own" ON public.aposta_itens
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.apostas a
    WHERE a.id = aposta_id AND a.user_id = (select auth.uid())
  ));

DROP POLICY IF EXISTS "aposta_itens_insert_own" ON public.aposta_itens;
CREATE POLICY "aposta_itens_insert_own" ON public.aposta_itens
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.apostas a
    WHERE a.id = aposta_id AND a.user_id = (select auth.uid())
  ));

DROP POLICY IF EXISTS "transacoes_select_own" ON public.transacoes;
CREATE POLICY "transacoes_select_own" ON public.transacoes
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
