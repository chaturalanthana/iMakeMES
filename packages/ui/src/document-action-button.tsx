import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react';
import {
  BackIcon,
  CancelIcon,
  ReopenIcon,
  CheckIcon,
  ConvertIcon,
  PaymentIcon,
  PrintIcon,
  ReceiveIcon,
  SaveIcon,
  TrashIcon,
} from './action-icons.js';
import { Button, type ButtonVariant } from './button.js';

export type DocumentAction =
  | 'back'
  | 'print'
  | 'delete'
  | 'draft'
  | 'complete'
  | 'payment'
  | 'convert'
  | 'receive'
  | 'cancel'
  | 'post'
  | 'reopen';

const ACTION: Record<
  DocumentAction,
  { variant: ButtonVariant; icon: ComponentType | null }
> = {
  back: { variant: 'ghost', icon: BackIcon },
  print: { variant: 'print', icon: PrintIcon },
  delete: { variant: 'danger', icon: TrashIcon },
  draft: { variant: 'draft', icon: SaveIcon },
  complete: { variant: 'primary', icon: CheckIcon },
  post: { variant: 'primary', icon: CheckIcon },
  payment: { variant: 'accent', icon: PaymentIcon },
  convert: { variant: 'accent', icon: ConvertIcon },
  receive: { variant: 'accent', icon: ReceiveIcon },
  cancel: { variant: 'secondary', icon: CancelIcon },
  reopen: { variant: 'secondary', icon: ReopenIcon },
};

export function DocumentActionButton({
  action,
  loading = false,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  action: DocumentAction;
  loading?: boolean;
  children: ReactNode;
}) {
  const { variant, icon: Icon } = ACTION[action];

  return (
    <Button variant={variant} loading={loading} {...props}>
      {!loading && Icon ? <Icon /> : null}
      {children}
    </Button>
  );
}
