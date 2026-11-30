import { pool } from '../db/pool.js';
import { seedDemo, seedSecurity } from '../seed.js';

const client = await pool.connect();
try {
  await seedSecurity(client);
  await seedDemo(client);
  console.log('seeded admin@imake.local / ChangeMe123!');
} finally {
  client.release();
  await pool.end();
}
