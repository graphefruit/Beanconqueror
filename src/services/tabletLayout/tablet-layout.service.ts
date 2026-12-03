import { DOCUMENT, inject, Service, signal } from '@angular/core';

/** Class on the document element that switches on the tablet layout rules in app.scss. */
export const TABLET_CLASS = 'bq-tablet';

/**
 * Shortest screen side (CSS px) from which a device is a tablet, as Android's
 * sw600dp. Phones stay below it in every orientation (the largest are about
 * 440px), the smallest iPad has 744px.
 */
export const TABLET_MIN_SHORTEST_SIDE = 600;

/** Window width from which a tablet shows list and detail side by side. */
export const SPLIT_MIN_WIDTH = 900;

/**
 * Whether list and detail fit side by side: on a tablet (shortest side from
 * 600) whose window is at least 900 wide. A large phone in landscape (iPhone
 * Pro Max, 932 × 430) is wide enough but stays a phone.
 */
export function splitLayout(width: number, height: number): boolean {
  return (
    Math.min(width, height) >= TABLET_MIN_SHORTEST_SIDE &&
    width >= SPLIT_MIN_WIDTH
  );
}

/**
 * Marks tablets on the document element. The viewport width alone cannot tell a
 * phone in landscape from a tablet, and the viewport height shrinks while the
 * on-screen keyboard is open, so the decision uses the screen, which neither
 * rotation nor the keyboard changes. Folding a device changes the screen and
 * fires a resize, so the mark is checked again then.
 */
@Service()
export class TabletLayoutService {
  private readonly document = inject(DOCUMENT);
  private readonly isTablet = signal(false);
  private readonly isSplit = signal(false);

  /** The device is a tablet (TABLET_CLASS). */
  public readonly tablet = this.isTablet.asReadonly();

  /** List and detail side by side (splitLayout); kept current on resize. */
  public readonly split = this.isSplit.asReadonly();

  public start(): void {
    this.apply();
    this.document.defaultView?.addEventListener('resize', () => this.apply());
  }

  private apply(): void {
    const screen = this.document.defaultView?.screen;
    const shortestSide = screen ? Math.min(screen.width, screen.height) : 0;
    this.isTablet.set(shortestSide >= TABLET_MIN_SHORTEST_SIDE);
    this.document.documentElement.classList.toggle(
      TABLET_CLASS,
      this.isTablet(),
    );
    // The window width follows split view on iPad; the height is the screen's,
    // so opening the keyboard does not fold the detail away while typing.
    this.isSplit.set(
      splitLayout(this.document.defaultView?.innerWidth ?? 0, shortestSide),
    );
  }
}
