import { pool } from '../db/pool.js';
import { rebuildProjections } from '../services/execution.js';

const result = await rebuildProjections();
console.log(result);
await pool.end();
