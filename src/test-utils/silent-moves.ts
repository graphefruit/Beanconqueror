type Move = (this: Node, ...nodes: Node[]) => unknown;

/** What a view puts its elements into the page with, and takes them away. */
const MOVES: readonly (readonly [object, string])[] = [
  [Element.prototype, 'remove'],
  [Node.prototype, 'appendChild'],
  [Node.prototype, 'insertBefore'],
  [Node.prototype, 'removeChild'],
];

const TOLD = ['blur', 'focusout'] as const;

/**
 * For each spec of the surrounding describe the browser tells nothing of a field that is moved
 * or taken away while it has the focus, as WebKit does and so every iPhone. Chromium, in which
 * the specs run, leaves such a field first, and what is typed in it counts there by chance.
 */
export function useSilentMoves(): void {
  let isMoving = false;
  const silence = (event: Event): void => {
    if (isMoving) {
      event.stopImmediatePropagation();
    }
  };

  beforeEach(() => {
    for (const [owner, name] of MOVES) {
      const moves = owner as Record<string, Move>;
      const { [name]: move } = moves;
      spyOn(moves, name).and.callFake(function (...nodes) {
        isMoving = true;
        try {
          return move.apply(this, nodes);
        } finally {
          isMoving = false;
        }
      });
    }
    TOLD.forEach((type) => window.addEventListener(type, silence, true));
  });

  afterEach(() =>
    TOLD.forEach((type) => window.removeEventListener(type, silence, true)),
  );
}
