import { config } from '../config.js';
import { runMigrations } from '../db/migrate.js';

await runMigrations(config.databaseUrl);
console.log('migrations applied');
