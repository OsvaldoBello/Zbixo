const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('../routes/auth');
const userRoutes = require('../routes/users');
const apostasRoutes = require('../routes/apostas');
const pagamentosRoutes = require('../routes/pagamentos');
const webhookRoutes = require('../routes/webhook');
const jogosRoutes = require('../routes/jogos');
const resultadosRoutes = require('../routes/resultados');
const tenantRoutes = require('../routes/tenant');
const fazendinhaRoutes = require('../routes/fazendinha');
const rifinhaRoutes = require('../routes/rifinha');
const instantaneosRoutes = require('../routes/instantaneos');
const cassinoRoutes = require('../routes/cassino');
const relatoriosRoutes = require('../routes/relatorios');
const v1MirrorRoutes = require('../routes/v1Mirror');

const app = express();
const isTestEnv = process.env.NODE_ENV === 'test';

// Webhook do Stripe / PIX precisa do body RAW antes do json()
app.use('/api/webhook', express.raw({ type: 'application/json' }), webhookRoutes);

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.FRONTEND_URL || '').split(',').map((o) => o.trim()).filter(Boolean)
];

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })
);
app.use(express.json());

// Rate limiting global (SSE stream fica isento para manter conexão persistente)
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 10000 : 300,
  skip: (req) => req.path === '/api/resultados/stream',
  message: { error: 'Muitas requisições, tente novamente em 15 minutos.' }
}));

// Rate limiting mais restrito para auth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTestEnv ? 5000 : 30,
  message: { error: 'Muitas tentativas de login.' }
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/apostas', apostasRoutes);
app.use('/api/pagamentos', pagamentosRoutes);
app.use('/api/jogos', jogosRoutes);
app.use('/api/resultados', resultadosRoutes);
app.use('/api/tenant', tenantRoutes);
app.use('/api/fazendinha', fazendinhaRoutes);
app.use('/api/rifinha', rifinhaRoutes);
app.use('/api/instantaneos', instantaneosRoutes);
app.use('/api/cassino', cassinoRoutes);
app.use('/api/relatorios', relatoriosRoutes);
app.use('/api/v1/app', v1MirrorRoutes);

app.get('/api/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date() }));

const PORT = process.env.PORT || 3001;
if (require.main === module) {
  const drawSchedulerService = require('./drawSchedulerService');
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando na porta ${PORT}`);
    drawSchedulerService.startPeriodicDrawScheduler({ intervalMs: 30000 });
  });
}

module.exports = app;
