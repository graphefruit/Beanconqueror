/** One frame of a chart. */
export interface PaintedFrame {
  readonly canvas: HTMLCanvasElement;
  readonly texts: {
    readonly text: string;
    readonly x: number;
    readonly y: number;
  }[];
  /** Its lines, those of the axes too, each in its colour. */
  readonly lines: { readonly colour: string; readonly dashed: boolean }[];
}

type Context = CanvasRenderingContext2D;

/** Tells of each call of a canvas, which paints all the same. */
function listenTo(
  method: 'clearRect' | 'fillText' | 'stroke',
  tell: (context: Context, args: readonly unknown[]) => void,
): void {
  const { prototype } = CanvasRenderingContext2D;
  const paint = Object.getOwnPropertyDescriptor(prototype, method).value as (
    ...args: unknown[]
  ) => void;
  spyOn(prototype, method).and.callFake(function (
    this: Context,
    ...args: unknown[]
  ) {
    tell(this, args);
    paint.apply(this, args);
  });
}

/**
 * Notes down every frame that a chart paints from now on, on whichever canvas;
 * call it in a `beforeEach`. It tells what is seen, not which calls have led
 * to it.
 */
export function watchPainting(): PaintedFrame[] {
  const frames: PaintedFrame[] = [];
  // A chart clears its canvas before it paints a frame.
  listenTo('clearRect', ({ canvas }) =>
    frames.push({ canvas, texts: [], lines: [] }),
  );
  listenTo('fillText', (_context, args) => {
    const [text, x, y] = args as [string, number, number];
    frames.at(-1)?.texts.push({ text, x, y });
  });
  listenTo('stroke', (context) =>
    frames.at(-1)?.lines.push({
      colour: context.strokeStyle as string,
      dashed: context.getLineDash().length > 0,
    }),
  );
  return frames;
}

/** What stands beside the plot, the left column first, each from its unit down. */
export function columnsOf({ texts }: PaintedFrame): string[][] {
  const places = [...new Set(texts.map(({ x }) => x))].sort((a, b) => a - b);
  return places
    .map((place) =>
      texts
        .filter(({ x }) => x === place)
        .sort((a, b) => a.y - b.y)
        .map(({ text }) => text),
    )
    .filter(({ length }) => length > 1);
}
