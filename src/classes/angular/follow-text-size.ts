import { followAndroidTextZoom, refreshTextScale } from './text-scale';

/**
 * Keeps the measured text size right while the app is open. Android hands a new
 * size over. iOS scales the root font by itself, also from the Control Center,
 * and no event tells of it: a box of 1rem that stays in the page gets another
 * width then.
 */
export function followTextSize(page: Window): void {
  followAndroidTextZoom(page);
  const { document } = page;
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;visibility:hidden;width:1rem';
  document.body.appendChild(box);
  new ResizeObserver(() => refreshTextScale(document)).observe(box);
}
