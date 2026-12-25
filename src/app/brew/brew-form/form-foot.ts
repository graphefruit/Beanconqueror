/**
 * The bar of the form in `page`: a sheet can end above it, and a message of the form stands there.
 * None where it ends the paper, as it does at very large text: then nothing has to leave it free.
 */
export function formFoot(page: HTMLElement): HTMLElement | undefined {
  const foot = page.querySelector<HTMLElement>('app-form-foot');
  return foot && !foot.closest('ion-content') ? foot : undefined;
}
