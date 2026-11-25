const path = require('path');
const { createRequire } = require('module');

const localRequire = createRequire(__filename);
function resolveDep(name) {
  try {
    return localRequire(name);
  } catch {
    const resolved = require.resolve(name, {
      paths: [__dirname, path.join(__dirname, 'services'), path.resolve(__dirname, '../..')]
    });
    return require(resolved);
  }
}

const dotenv = resolveDep('dotenv');
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.join(__dirname, 'services', '.env') });
}

const { Pool } = resolveDep('pg');

const connectionString = process.env.DATABASE_URL || '';
const isPlaceholder =
  !connectionString ||
  connectionString.includes('usuario:senha@host') ||
  connectionString.includes('[YOUR-PASSWORD]');

const usesSsl =
  process.env.NODE_ENV === 'production' ||
  connectionString.includes('supabase.co') ||
  connectionString.includes('supabase.com') ||
  connectionString.includes('sslmode=require');

const pool = new Pool(
  isPlaceholder
    ? { connectionTimeoutMillis: 2000, allowExitOnIdle: true }
    : {
        connectionString,
        ssl: usesSsl ? { rejectUnauthorized: false } : false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        allowExitOnIdle: true
      }
);

pool.isConfigured = !isPlaceholder;
pool._nativeQuery = pool.query;
pool._nativeConnect = pool.connect;

pool.on('error', (err) => console.error('Erro no pool PostgreSQL:', err.message));

module.exports = pool;
