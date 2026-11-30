export const config = {
  port: Number(process.env.API_PORT ?? 3201),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://imake:imake@127.0.0.1:54339/imake',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-change-me-to-32-characters-min',
  webOrigin: process.env.WEB_ORIGIN ?? 'http://127.0.0.1:5373',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  attachmentDir: process.env.ATTACHMENT_DIR ?? '.data/attachments',
  offlinePolicyHours: Number(process.env.OFFLINE_POLICY_HOURS ?? 12),
  leaseHours: Number(process.env.LEASE_HOURS ?? 12),
};
