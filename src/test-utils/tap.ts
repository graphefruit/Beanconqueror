import { accessibleName } from './accessible-name';

/** What a screen reader says for a button; Ionic hands an aria-label on to the button it renders. */
function buttonName(button: HTMLElement): string {
  const rendered = button.shadowRoot?.querySelector('button');
  return rendered?.ariaLabel ?? button.ariaLabel ?? accessibleName(button);
}

/**
 * Taps the button with this name. A value that follows the name, such as the
 * time in "Done 0:24", may be left out.
 */
export function tap(host: HTMLElement, name: string): void {
  const buttons = [
    ...host.querySelectorAll<HTMLButtonElement | HTMLIonButtonElement>(
      'button, ion-button',
    ),
  ].map((button) => ({ button, name: buttonName(button) }));
  const found =
    buttons.find((candidate) => candidate.name === name) ??
    buttons.find((candidate) => candidate.name.startsWith(`${name} `));
  if (!found) {
    const names = buttons.map((candidate) => candidate.name).join(', ');
    throw new Error(`There is no button "${name}", only ${names}`);
  }
  // click() on an ion-button reaches the app although it is disabled.
  if (found.button.disabled) {
    throw new Error(`The button "${found.name}" is disabled`);
  }
  found.button.click();
}
