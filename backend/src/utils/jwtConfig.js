const DEV_FALLBACK_SECRET = 'zbixo-dev-secret-local-2026';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret === DEV_FALLBACK_SECRET || secret.length < 16) {
      throw new Error('JWT_SECRET explícito e seguro (>= 16 caracteres) é obrigatório em NODE_ENV=production.');
    }
    return secret;
  }
  return secret || DEV_FALLBACK_SECRET;
}

module.exports = { getJwtSecret, DEV_FALLBACK_SECRET };
