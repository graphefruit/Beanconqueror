import type { IonContent } from '@ionic/angular';

/** Room the floating "+" takes at the end of a list. */
const ADD_ROOM_PX = 88;

/** Below the top of the list, the top of an opened card stays this far. */
const TOP_ROOM_PX = 8;

interface Edges {
  readonly top: number;
  readonly bottom: number;
}

/**
 * How far a list scrolls up once a card opens: until the card ends
 * above the room of the "+", but never so far that its top leaves the view.
 */
export function revealDistance(card: Edges, view: Edges): number {
  const hidden = card.bottom - (view.bottom - ADD_ROOM_PX);
  const room = card.top - (view.top + TOP_ROOM_PX);
  return Math.max(0, Math.min(hidden, room));
}

/** Scrolls `content` so the opened `card` shows as `revealDistance` says. */
export async function revealCard(
  content: IonContent | undefined,
  card: Element | null,
  animate: boolean,
): Promise<void> {
  if (!content || !card) {
    return;
  }
  const scroller = await content.getScrollElement();
  const distance = revealDistance(
    card.getBoundingClientRect(),
    scroller.getBoundingClientRect(),
  );
  if (distance > 0) {
    await content.scrollByPoint(0, distance, animate ? 200 : 0);
  }
}

/** What is brought into view counts as there once it has stood still for this long. */
const RESTS_MS = 300;
const GIVES_UP_MS = 2000;
/** A page held up draws nothing meanwhile: between two drawings no more time than this counts. */
const LONGEST_FRAME_MS = 50;
/** Above a message a row stays this far. */
const MESSAGE_ROOM_PX = 8;

/** How far a list scrolls until `row` is in `view`, by its top where it is higher than that. */
export function rowDistance(row: Edges, view: Edges): number {
  const isHigher = row.bottom - row.top > view.bottom - view.top;
  if (isHigher || row.top < view.top) {
    return row.top - view.top;
  }
  return Math.max(0, row.bottom - view.bottom);
}

/**
 * Resolves once the page was drawn again. The observer tells it after the rows were measured;
 * after a hold-up several frames can be called at once, with nothing drawn between them.
 */
function drawn(): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver(() => {
      observer.disconnect();
      resolve();
    });
    observer.observe(document.documentElement);
  });
}

/** The top of the message at the foot, below everything while there is none. */
function messageTop(): number {
  const tops = [...document.querySelectorAll('ion-toast')]
    .map((toast) =>
      toast.shadowRoot
        ?.querySelector('.toast-wrapper')
        ?.getBoundingClientRect(),
    )
    .filter((box) => !!box && box.height > 0)
    .map((box) => box.top);
  return Math.min(Infinity, ...tops);
}

/**
 * Brings what `find` finds into view and keeps it there, clear of the "+" and of a message
 * that comes meanwhile, while the list still draws and measures its rows. What is not drawn
 * yet `goTo` asks the list for, again and again, as the rows above may turn out higher or
 * lower than it took them for. Resolves once it stands still; a touch of the user ends it.
 */
export async function bringIntoView(
  content: IonContent | undefined,
  find: () => Element | null | undefined,
  goTo: () => void,
): Promise<void> {
  const scroller = await content?.getScrollElement();
  if (!scroller) {
    return;
  }
  const taken = new AbortController();
  for (const type of ['touchstart', 'wheel', 'pointerdown']) {
    scroller.addEventListener(type, () => taken.abort(), {
      passive: true,
      signal: taken.signal,
    });
  }
  /** Whether it had to move, or is not drawn yet. */
  const move = () => {
    const row = find();
    if (!row) {
      goTo();
      return true;
    }
    const view = scroller.getBoundingClientRect();
    const distance = rowDistance(row.getBoundingClientRect(), {
      top: view.top + TOP_ROOM_PX,
      bottom: Math.min(
        view.bottom - ADD_ROOM_PX,
        messageTop() - MESSAGE_ROOM_PX,
      ),
    });
    const before = scroller.scrollTop;
    if (Math.abs(distance) >= 1) {
      scroller.scrollTop += distance;
    }
    return Math.abs(scroller.scrollTop - before) >= 1;
  };
  let rested = 0;
  let passed = 0;
  let last = performance.now();
  while (!taken.signal.aborted && rested < RESTS_MS && passed < GIVES_UP_MS) {
    const now = performance.now();
    const frame = Math.min(now - last, LONGEST_FRAME_MS);
    last = now;
    passed += frame;
    rested = move() ? 0 : rested + frame;
    await drawn();
  }
  taken.abort();
}
