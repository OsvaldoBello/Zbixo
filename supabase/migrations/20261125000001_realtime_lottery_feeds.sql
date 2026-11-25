-- ZBIXO Real-Time Lottery, Caixa & Sportsbook Feeds Migration
-- Idempotent DDL aligned with supabase-postgres-best-practices

-- 1. Extend public.resultados with real-time source & Caixa draw metadata
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS fonte VARCHAR(60) NOT NULL DEFAULT 'manual';
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS concurso INT;
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS dezenas_sorteadas JSONB;
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS numero_ganhador TEXT;
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS proximo_concurso INT;
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS data_proximo_concurso DATE;
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS valor_estimado_proximo NUMERIC(14,2);
ALTER TABLE public.resultados ADD COLUMN IF NOT EXISTS verificado_em TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_resultados_loteria_data_fonte
  ON public.resultados(loteria, data DESC, fonte);

CREATE INDEX IF NOT EXISTS idx_resultados_concurso
  ON public.resultados(concurso)
  WHERE concurso IS NOT NULL;

-- 2. Extend public.rifas with optional Federal contest tracking
ALTER TABLE public.rifas ADD COLUMN IF NOT EXISTS federal_concurso INT;
ALTER TABLE public.rifas ADD COLUMN IF NOT EXISTS fonte VARCHAR(60);

-- 3. Feed synchronization audit logs
CREATE TABLE IF NOT EXISTS public.feed_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(60) NOT NULL,
  category VARCHAR(40) NOT NULL,
  status VARCHAR(20) NOT NULL,
  items_ingested INT NOT NULL DEFAULT 0,
  settled_pules INT NOT NULL DEFAULT 0,
  duration_ms INT,
  error_message TEXT,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feed_sync_logs_provider_time
  ON public.feed_sync_logs(provider, synced_at DESC);

ALTER TABLE public.feed_sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feed_sync_logs_public_select" ON public.feed_sync_logs;
CREATE POLICY "feed_sync_logs_public_select" ON public.feed_sync_logs
  FOR SELECT TO anon, authenticated USING (true);
