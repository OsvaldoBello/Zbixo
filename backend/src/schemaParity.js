const REQUIRED_CORE_TABLES = [
  'users',
  'loterias',
  'horarios_extracao',
  'modalidades',
  'colocacoes',
  'modalidade_colocacoes',
  'apostas',
  'aposta_itens',
  'resultados',
  'transacoes'
];

const REQUIRED_PLATFORM_TABLES = [
  'tenant_bases',
  'auth_refresh_tokens',
  'email_verifications',
  'kyc_validations',
  'promocoes_ofertas',
  'user_notifications',
  'push_subscriptions',
  'fazendinha_pools',
  'fazendinha_apostas',
  'rifas',
  'rifa_tickets',
  'raspadinha_saldos',
  'raspadinha_jogadas',
  'roletinha_jogadas',
  'casino_games',
  'casino_sessions',
  'casino_rounds',
  'horoscopos',
  'milhar_brinde_sorteios',
  'pix_charges',
  'feed_sync_logs'
];

const REQUIRED_FUNCTIONS = ['zbixo_adjust_wallet_balance'];

module.exports = {
  REQUIRED_CORE_TABLES,
  REQUIRED_PLATFORM_TABLES,
  REQUIRED_TABLES: [...REQUIRED_CORE_TABLES, ...REQUIRED_PLATFORM_TABLES],
  REQUIRED_FUNCTIONS
};
