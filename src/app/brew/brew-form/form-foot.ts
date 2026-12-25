/** The bar of the form in `page`: a sheet can end above it, and a message of the form stands there. */
export function formFoot(page: HTMLElement): HTMLElement | undefined {
  return page.querySelector<HTMLElement>('app-form-foot') ?? undefined;
}
