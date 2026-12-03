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
  /** Width the text needs: its own scroll width, or its box where that is wider. */
  contentWidth: number;
  /** Width left of it on screen: its box, cut by the nearest ancestor that clips. */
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
