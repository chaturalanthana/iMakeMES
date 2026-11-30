import { Toaster, toast } from 'sonner';
import { ErrorCode, type ApiErrorBody } from '@imake/shared';

export function FeedbackToaster() {
  return <Toaster position="top-center" offset={20} richColors closeButton />;
}

export const feedback = {
  success(message: string) {
    toast.success(message);
  },
  warning(message: string) {
    toast.warning(message);
  },
  error(message: string) {
    toast.error(message);
  },
  fromApi(error: ApiErrorBody) {
    const fields = error.fields ? ` ${Object.values(error.fields).join(' ')}` : '';
    const showReference =
      error.code !== ErrorCode.VALIDATION_FAILED && Boolean(error.correlationId);
    toast.error(
      `${error.message}${fields}`.trim(),
      showReference ? { description: error.correlationId } : undefined,
    );
  },
  progress(message: string) {
    return toast.loading(message);
  },
};
