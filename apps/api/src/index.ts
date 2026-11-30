import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { createApp } from './app.js';

if (process.env.NODE_ENV === 'development') {
  await runMigrations(config.databaseUrl);
}

createApp().listen(config.port, () => {
  console.log(`iMake MES API listening on ${config.port}`);
});
