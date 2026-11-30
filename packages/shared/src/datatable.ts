import { z } from 'zod';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT, MAX_SEARCH_RESULTS } from './errors.js';

export const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*\.(asc|desc)$/)
    .optional(),
  search: z.string().max(200).optional(),
});

export type ListQueryInput = z.infer<typeof listQuerySchema>;

export type PageMeta = {
  limit: number;
  nextCursor: string | null;
  offset?: number;
  total?: number;
  hasMore: boolean;
};

export type ListResponse<T> = {
  items: T[];
  page: PageMeta;
  sort: string;
  filters: Record<string, string>;
};

export type LiveSearchItem = {
  id: string;
  label: string;
  secondary?: string;
  depth?: number;
  unitName?: string;
  onHand?: string | null;
  salesPrice?: string | null;
  purchasePrice?: string | null;
  productId?: string;
  batchId?: string;
  batchCode?: string;
};

export function listResponse<T>(
  items: T[],
  input: { limit: number; offset: number; total: number; sort?: string },
  filters: Record<string, string> = {},
): ListResponse<T> {
  return {
    items,
    page: {
      limit: input.limit,
      offset: input.offset,
      total: input.total,
      hasMore: input.offset + items.length < input.total,
      nextCursor: null,
    },
    sort: input.sort ?? 'createdAt.desc',
    filters,
  };
}
