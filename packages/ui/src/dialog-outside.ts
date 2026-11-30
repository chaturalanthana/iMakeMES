/** Modals stay open until an explicit close, cancel, or save action. */
export function preventModalDismiss(event: Event) {
  event.preventDefault();
}
