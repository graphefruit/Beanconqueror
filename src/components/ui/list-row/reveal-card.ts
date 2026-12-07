import type { IonContent } from '@ionic/angular';

/** Room the floating "+" takes at the end of a list (V5 T4). */
const ADD_ROOM_PX = 88;

/** Below the top of the list, the top of an opened card stays this far. */
const TOP_ROOM_PX = 8;

interface Edges {
  readonly top: number;
  readonly bottom: number;
}

/**
 * How far a list scrolls up once a card opens (V5 T1): until the card ends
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
