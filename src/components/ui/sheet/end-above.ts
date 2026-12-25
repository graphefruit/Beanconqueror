import type { SheetHost } from '../../../interfaces/overlay/sheet-host';

/**
 * Lets a sheet that is about to open end at the upper edge of `bar`, wherever that edge goes
 * meanwhile: a bar grows with its words and moves with the keyboard of the phone. The styles of
 * `bq-sheet--above` take what lies below it off the sheet and its dimming.
 */
export function endAbove(modal: HTMLIonModalElement, bar: HTMLElement): void {
  (modal as SheetHost).endsAbove = bar;
  const app = modal.parentElement;
  const follow = () => {
    const { top, height } = bar.getBoundingClientRect();
    const below = height ? app.getBoundingClientRect().bottom - top : 0;
    modal.style.setProperty('--bq-sheet-above', `${below}px`);
  };
  const sizes = new ResizeObserver(follow);
  sizes.observe(bar);
  sizes.observe(app);
  follow();
  modal.addEventListener('ionModalDidPresent', () =>
    // Ionic takes no tap beside a sheet that lets the focus out, so its host does.
    modal.addEventListener('click', (tap) => {
      if (tap.composedPath()[0] === modal) {
        void modal.dismiss(undefined, 'backdrop');
      }
    }),
  );
  modal.addEventListener('ionModalDidDismiss', () => sizes.disconnect());
}
