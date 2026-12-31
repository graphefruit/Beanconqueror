/** Between a message and what it stands above. */
const GAP = 12;

/** What lies higher than this part of the screen is no foot, e.g. of a dialog opened over it. */
const FOOT_BEGINS = 0.4;

/** At the foot of a page or a sheet. The place of the "+" counts also while it is away. */
const FEET = 'ion-footer, app-add-button, ion-tab-bar';

/** Any of these can put another foot below a message that is shown. */
const CHANGES = [
  'ionModalDidPresent',
  'ionModalWillDismiss',
  'ionModalDidDismiss',
  'ionViewDidEnter',
  'keyboardWillShow',
  'keyboardWillHide',
];

/** The upper edge of the keyboard, which lies over the page on a phone. */
let keyboardTop = Number.POSITIVE_INFINITY;

/**
 * The page as it was before the keyboard came: an iPhone makes it smaller for
 * that, and tells of the keyboard once more when it changes.
 */
let before: { readonly width: number; readonly height: number } | undefined;

// Capturing, like `place` in `keepAtFoot`: WebKit calls those first, and in turn.
window.addEventListener(
  'keyboardWillShow',
  (event) => {
    const { keyboardHeight = 0 } = event as Event & { keyboardHeight?: number };
    if (before?.width !== window.innerWidth) {
      before = { width: window.innerWidth, height: window.innerHeight };
    }
    keyboardTop = before.height - keyboardHeight;
  },
  true,
);
window.addEventListener(
  'keyboardWillHide',
  () => {
    before = undefined;
    keyboardTop = Number.POSITIVE_INFINITY;
  },
  true,
);

/** Shown, and on the page shown, not one hidden below it. */
function isShown(element: HTMLElement): boolean {
  return (
    element.getClientRects().length > 0 && !element.closest('.ion-page-hidden')
  );
}

/**
 * The dialog on top. Ionic takes the touches from one that is closing, and what
 * was chosen in it runs then: its foot counts no more.
 */
function dialogOnTop(leaving?: EventTarget | null): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('ion-modal')]
    .reverse()
    .find(
      (modal) =>
        modal !== leaving &&
        modal.style.pointerEvents !== 'none' &&
        isShown(modal),
    );
}

/** The highest edge that a message has to stand above, on the screen. */
export function footEdge(
  above?: HTMLElement,
  leaving?: EventTarget | null,
): number {
  const dialog = dialogOnTop(leaving);
  const feet = [
    ...(dialog ?? document).querySelectorAll<HTMLElement>(FEET),
  ].filter(
    (foot) =>
      isShown(foot) && (dialog !== undefined || !foot.closest('ion-modal')),
  );
  const viewport = window.visualViewport;
  const screen = Math.min(
    window.innerHeight,
    keyboardTop,
    viewport ? viewport.offsetTop + viewport.height : window.innerHeight,
  );
  return [...feet, ...(above && isShown(above) ? [above] : [])]
    .map((foot) => foot.getBoundingClientRect().top)
    .filter((top) => top >= window.innerHeight * FOOT_BEGINS)
    .reduce((highest, top) => Math.min(highest, top), screen);
}

/**
 * Keeps `toast` just above what stands at the foot of the screen: the bar of
 * the tabs, a "+", the keys of the page or sheet on top, `above`, the keyboard.
 * Returns what ends it.
 */
export function keepAtFoot(
  toast: HTMLElement,
  above?: HTMLElement,
): () => void {
  const place = (event?: Event) => {
    const edge = footEdge(
      above,
      event?.type === 'ionModalWillDismiss' ? event.target : undefined,
    );
    const from = window.innerHeight - edge;
    toast.style.setProperty(
      '--bq-toast-bottom',
      from > 0
        ? `${from + GAP}px`
        : `calc(${GAP}px + var(--ion-safe-area-bottom, 0px))`,
    );
  };
  place();
  // Those of a page do not bubble.
  CHANGES.forEach((type) => window.addEventListener(type, place, true));
  window.addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
  return () => {
    CHANGES.forEach((type) => window.removeEventListener(type, place, true));
    window.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('resize', place);
  };
}
