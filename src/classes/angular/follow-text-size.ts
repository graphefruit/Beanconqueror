import { refreshTextScale } from './text-scale';

/**
 * iOS scales the root font by itself when the text size is changed, also while
 * the app stays open (Control Center), and no event tells of it. A box of 1rem
 * that stays in the page gets another width then.
 */
export function followTextSize(document: Document): void {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;visibility:hidden;width:1rem';
  document.body.appendChild(box);
  new ResizeObserver(() => refreshTextScale(document)).observe(box);
}
