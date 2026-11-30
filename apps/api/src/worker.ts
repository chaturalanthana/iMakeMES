import { PgBoss } from 'pg-boss';
import { config } from './config.js';
import { deliverOutbox } from './services/webhooks.js';

const boss = new PgBoss(config.databaseUrl);
await boss.start();
await boss.createQueue('integration.dispatch');
await boss.work('integration.dispatch', async () => {
  await deliverOutbox();
});
setInterval(() => {
  void boss.send('integration.dispatch', {});
}, 2000);
console.log('iMake MES worker started');
