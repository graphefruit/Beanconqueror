/**
 * Types `text` into the Ionic field with this name, which is its label or its
 * aria-label, and leaves the field.
 */
export async function typeInto(
  host: HTMLElement,
  name: string,
  text: string,
): Promise<void> {
  const fields = [...host.querySelectorAll('ion-input')];
  const inputs = await Promise.all(
    fields.map((field) => field.getInputElement()),
  );
  // Ionic hands an aria-label on to the input it renders.
  const input = inputs.find(
    ({ ariaLabel }, i) => ariaLabel === name || fields[i].label === name,
  );
  if (!input) {
    throw new Error(`There is no field "${name}"`);
  }
  typeText(input, text);
}

/** Types `text` into what Ionic renders for a field, in place of what stands there, and leaves it. */
export function typeText(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string,
): void {
  input.dispatchEvent(new FocusEvent('focus'));
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new FocusEvent('blur'));
}
