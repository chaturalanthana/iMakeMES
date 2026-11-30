import { z } from 'zod';

export const salesChannelSchema = z.enum(['web', 'pos', 'mobile']);
export type SalesChannel = z.infer<typeof salesChannelSchema>;

export const salesChannelLabels: Record<SalesChannel, string> = {
  web: 'Web',
  pos: 'POS',
  mobile: 'Mobile',
};
