import Fastify from 'fastify';
import { Desk2App, verifyWebhook } from '@desk2app/sdk';

const app = Fastify({ logger: false });
const d2a = new Desk2App(); // reads DESK2APP_API_KEY

// Replace with your own auth. desk2app only needs a stable user id.
app.decorateRequest('user', null);
app.addHook('onRequest', async (req) => { req.user = { id: 'demo-user', name: 'Demo user' }; });

app.post('/desk2app/pair', async (req) => {
  return d2a.pairing.create({ userId: req.user.id, displayName: req.user.name }); // { url, code, expiresAt }
});

app.post('/orders', async (req) => {
  const order = req.body; // save it in your database first
  await d2a.notifications.send({
    userId: order.ownerId,
    title: `New order #${order.id}`,
    body: `€${order.total} from ${order.customer}`,
    deepLink: `/orders/${order.id}`,
    dedupeKey: `order-${order.id}`,
  });
  return { ok: true };
});

app.post('/quotes/:id/send', async (req) => {
  const approval = await d2a.approvals.request({
    userId: req.user.id,
    title: `Send quote ${req.params.id}?`,
    body: '€1,250 excl. VAT to Acme BV',
    deepLink: `/quotes/${req.params.id}`,
  });
  return { approvalId: approval.id }; // save it with the quote
});

// The webhook needs the raw body. This parser only applies inside this plugin.
app.register(async (scope) => {
  scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));

  scope.post('/desk2app/webhook', async (req, reply) => {
    try {
      const event = await verifyWebhook(req.body, req.headers['desk2app-signature'], process.env.DESK2APP_WEBHOOK_SECRET);
      if (event.type === 'approval.decided' && event.data.decision === 'approve') {
        console.log('approved', event.data.approvalId); // send the quote
      }
      return 'ok';
    } catch {
      return reply.code(400).send('Invalid signature');
    }
  });
});

await app.listen({ port: Number(process.env.PORT) || 3000 });
