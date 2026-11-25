import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function startProcess(label, cmd, args, extraEnv = {}) {
  const proc = spawn(cmd, args, {
    cwd: rootDir,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  proc.stdout.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.trim()) console.log(`[${label}] ${line}`);
    }
  });

  proc.stderr.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line.trim()) console.error(`[${label}] ${line}`);
    }
  });

  return proc;
}

console.log('Iniciando ZBIXO / MegaBixo localmente (Backend 3001 + Frontend 5173)...');
const backend = startProcess('BACKEND', process.execPath, ['backend/src/services/server.js'], {
  PORT: process.env.PORT || '3001',
});
const frontend = startProcess(
  'FRONTEND',
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173']
);

function shutdown() {
  console.log('\nEncerrando serviços ZBIXO...');
  try { backend.kill(); } catch { /* ignore */ }
  try { frontend.kill(); } catch { /* ignore */ }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
