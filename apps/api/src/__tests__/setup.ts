import { inject } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-access-secret-min-32-characters!!';
process.env.LOG_LEVEL = 'silent';
process.env.DATABASE_URL = inject('DATABASE_URL');
process.env.ATTACHMENT_DIR = '.data/test-attachments';
