export const ErrorCode = {
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  CONCURRENCY_CONFLICT: 'CONCURRENCY_CONFLICT',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  STOCK_INSUFFICIENT: 'STOCK_INSUFFICIENT',
  MACHINE_BUSY: 'MACHINE_BUSY',
  MACHINE_DOWN: 'MACHINE_DOWN',
  POLICY_EXPIRED: 'POLICY_EXPIRED',
  IMMUTABLE_RECORD: 'IMMUTABLE_RECORD',
  COLUMN_BUDGET: 'COLUMN_BUDGET',
  INTERNAL: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export type ApiErrorBody = {
  code: ErrorCode | string;
  message: string;
  correlationId: string;
  fields?: Record<string, string>;
};

export const DEFAULT_PAGE_LIMIT = 25;
export const MAX_PAGE_LIMIT = 100;
export const MAX_SEARCH_RESULTS = 20;

/** Postgres hard column limit. Dropped columns still count. */
export const LEDGER_COLUMN_HARD_LIMIT = 1600;
export const LEDGER_COLUMN_WARN = 1100;
export const LEDGER_COLUMN_BLOCK = 1300;
