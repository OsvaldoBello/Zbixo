const fs = require('fs');
const path = require('path');
const pool = require('./db');

const MIGRATIONS_DIR = path.resolve(__dirname, '../../supabase/migrations');
const MIGRATION_PATH = path.join(MIGRATIONS_DIR, '20261116000001_init_zbixo_schema.sql');

function getMigrationFiles() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => path.join(MIGRATIONS_DIR, f));
}

async function runMigrations() {
  if (!pool.isConfigured) {
    throw new Error('DATABASE_URL não configurada em backend/src/services/.env');
  }

  const files = getMigrationFiles();
  const client = await pool.connect();
  try {
    for (const filePath of files) {
      const sql = fs.readFileSync(filePath, 'utf8');
      await client.query(sql);
      console.log(`✅ Migration aplicada: ${path.basename(filePath)}`);
    }
    console.log(`✅ Total de ${files.length} migrations executadas com sucesso`);
  } catch (err) {
    console.error('❌ Erro nas migrations:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => pool.end())
    .catch(() => process.exit(1));
}

module.exports = { runMigrations, getMigrationFiles, MIGRATIONS_DIR, MIGRATION_PATH };
