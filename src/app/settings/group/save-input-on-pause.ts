import { DestroyRef, inject } from '@angular/core';

/**
 * Text fields of the settings save once, when they lose focus (R9). When the
 * app goes to the background, the field that is being edited loses focus, so
 * what was typed is saved before the app may be closed. Call in an injection
 * context.
 */
export function saveInputOnPause(): void {
  const blur = () => {
    if (document.hidden && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };
  document.addEventListener('visibilitychange', blur);
  inject(DestroyRef).onDestroy(() =>
    document.removeEventListener('visibilitychange', blur),
  );
}
