-- Security hardening for zbixo_adjust_wallet_balance + covering FK indexes
BEGIN;

ALTER FUNCTION public.zbixo_adjust_wallet_balance(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB)
  SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.zbixo_adjust_wallet_balance(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.zbixo_adjust_wallet_balance(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB)
  TO service_role;

CREATE INDEX IF NOT EXISTS idx_casino_rounds_session ON public.casino_rounds(session_id);
CREATE INDEX IF NOT EXISTS idx_milhar_brinde_aposta ON public.milhar_brinde_sorteios(aposta_id);

COMMIT;
