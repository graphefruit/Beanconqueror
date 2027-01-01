/**
 * Rules of the small-screen layout specs, apart from the browser so they are tested on their own
 * (layout-rules.check.ts). The browser side measures, these functions judge. One pixel is
 * rounding, not a finding.
 */

export interface Extent {
  name: string;
  scrollWidth: number;
  clientWidth: number;
}

/** Boxes whose content is wider than the box itself: the screen scrolls sideways or text is cut. */
export function overflowing(extents: readonly Extent[]): string[] {
  return extents
    .filter((extent) => extent.scrollWidth > extent.clientWidth + 1)
    .map((extent) => extent.name);
}

export interface Edge {
  name: string;
  left: number;
  right: number;
}

/** Elements that start before or end after the visible width. */
export function outsideViewport(
  edges: readonly Edge[],
  viewportWidth: number,
): string[] {
  return edges
    .filter((edge) => edge.left < -1 || edge.right > viewportWidth + 1)
    .map(
      (edge) =>
        `${edge.name} (${Math.round(edge.left)}–${Math.round(edge.right)})`,
    );
}

export interface TextBox {
  name: string;
  /** Width the text needs: its box plus what the text overflows the box by. */
  contentWidth: number;
  /** Width left of it on screen: its box, cut by every ancestor that clips. */
  visibleWidth: number;
  /** `text-overflow: ellipsis`: shortening the text is intended there. */
  ellipsis: boolean;
}

/** Texts cut off by their own box or a clipping ancestor, unless an ellipsis is intended. */
export function clippedTexts(boxes: readonly TextBox[]): string[] {
  return boxes
    .filter((box) => !box.ellipsis && box.contentWidth > box.visibleWidth + 1)
    .map((box) => box.name);
}

export interface Target {
  name: string;
  width: number;
  height: number;
  /** A link inside running text: WCAG 2.5.8 exempts it, its size is the text's. */
  inline: boolean;
}

export interface TargetException {
  name: RegExp;
  /** Why this control may be smaller; required, so every exception says why. */
  reason: string;
}

/** Controls smaller than `min` CSS pixels in either direction, except the excused ones. */
export function smallTargets(
  targets: readonly Target[],
  min: number,
  exceptions: readonly TargetException[] = [],
): string[] {
  return targets
    .filter((target) => !target.inline)
    .filter((target) => target.width < min - 0.5 || target.height < min - 0.5)
    .filter((target) => !exceptions.some(({ name }) => name.test(target.name)))
    .map(
      (target) =>
        `${target.name} (${Math.round(target.width)}×${Math.round(target.height)})`,
    );
}

export interface RowContent {
  name: string;
  /** Distance of the content from the start and end edge of its card. */
  start: number;
  end: number;
}

/** Row contents closer than `min` CSS pixels to an edge of their card. */
export function atCardEdge(
  contents: readonly RowContent[],
  min: number,
): string[] {
  return contents
    .filter((content) => Math.min(content.start, content.end) < min - 0.5)
    .map(
      (content) =>
        `${content.name} (${Math.round(content.start)}/${Math.round(content.end)})`,
    );
}

export interface TextLines {
  name: string;
  /** The top of every box the text is laid out in. */
  tops: number[];
}

/** Texts laid out on more than one line, e.g. a name broken inside its word. */
export function onSeveralLines(texts: readonly TextLines[]): string[] {
  return texts
    .filter((text) => Math.max(...text.tops) - Math.min(...text.tops) > 1)
    .map((text) => `${text.name} (${text.tops.length} boxes)`);
}

export interface RowCorners {
  name: string;
  /** Whether the row rounds its top and its bottom corners. */
  top: boolean;
  bottom: boolean;
}

/**
 * Rows of one card, in order, whose corners do not follow the card: only the first row rounds
 * its top and only the last its bottom. Below the heading of a card none rounds its top.
 */
export function misrounded(
  rows: readonly RowCorners[],
  headed = false,
): string[] {
  return rows
    .filter(
      (row, index) =>
        row.top !== (index === 0 && !headed) ||
        row.bottom !== (index === rows.length - 1),
    )
    .map(
      (row) =>
        `${row.name} (${row.top ? 'top' : '-'}/${row.bottom ? 'bottom' : '-'})`,
    );
}

export interface Box {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Pairs of boxes lying on each other by more than half a pixel. */
export function overlapping(boxes: readonly Box[]): string[] {
  return boxes.flatMap((box, index) =>
    boxes
      .slice(index + 1)
      .filter(
        (other) =>
          Math.min(box.right, other.right) - Math.max(box.left, other.left) >
            0.5 &&
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) >
            0.5,
      )
      .map((other) => `${box.name} on ${other.name}`),
  );
}
