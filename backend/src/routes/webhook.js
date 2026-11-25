const router = require('express').Router();
const walletService = require('../services/walletService');

router.post('/', async (req, res) => {
  let event;
  const sig = req.headers['stripe-signature'];
  const stripe = walletService.getStripeClient();

  if (stripe && process.env.STRIPE_WEBHOOK_SECRET && sig) {
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }
  } else {
    try {
      event = Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString('utf8')) : req.body;
    } catch (err) {
      return res.status(400).json({ error: `Payload inválido: ${err.message}` });
    }
  }

  if (event?.type === 'payment_intent.succeeded') {
    const pi = event.data?.object;
    if (pi?.id) {
      const outcome = await walletService.confirmPixCharge(pi.id);
      return res.json({ received: true, ...outcome });
    }
  }

  return res.json({ received: true });
});

module.exports = router;
