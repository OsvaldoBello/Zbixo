const { EventEmitter } = require('node:events');

const bus = new EventEmitter();
bus.setMaxListeners(100);

const sseClients = new Set();

function formatSseMessage(eventName, payload) {
  const dataStr = JSON.stringify(payload ?? {});
  return `event: ${eventName}\ndata: ${dataStr}\n\n`;
}

function broadcast(eventName, payload) {
  bus.emit(eventName, payload);
  const frame = formatSseMessage(eventName, payload);
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function registerSseClient(req, res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  sseClients.add(res);
  res.write(
    formatSseMessage('connected', {
      ok: true,
      connectedAt: new Date().toISOString(),
      clients: sseClients.size
    })
  );

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  const cleanup = () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  };

  req.on('close', cleanup);
  req.on('error', cleanup);
  return cleanup;
}

function getConnectedClientsCount() {
  return sseClients.size;
}

module.exports = {
  bus,
  broadcast,
  registerSseClient,
  getConnectedClientsCount
};
