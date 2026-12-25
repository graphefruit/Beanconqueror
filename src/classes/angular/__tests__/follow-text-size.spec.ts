import { followTextSize } from '../follow-text-size';
import {
  ANDROID_TEXT_ZOOM_EVENT,
  appTextScale,
  refreshTextScale,
} from '../text-scale';

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

describe('followTextSize', () => {
  let before: readonly Element[];

  function resetTextSize(): void {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  }

  beforeEach(() => {
    resetTextSize();
    before = [...document.body.children];
  });

  /** A box that stays behind would measure anew in each later case that changes the size. */
  afterEach(async () => {
    [...document.body.children]
      .filter((one) => !before.includes(one))
      .forEach((one) => one.remove());
    await nextFrame();
    await nextFrame();
    resetTextSize();
  });

  async function until(done: () => boolean): Promise<void> {
    for (let frame = 0; frame < 30 && !done(); frame++) {
      await nextFrame();
    }
  }

  it('measures the text size anew when the system changes it, without an event', async () => {
    const scale = appTextScale();
    expect(scale()).toBe(1);

    followTextSize(window);
    // As iOS does it: the root font grows while the app is open.
    document.documentElement.style.fontSize = '200%';
    await until(() => scale() === 2);
    expect(scale()).toBe(2);

    document.documentElement.style.fontSize = '';
    await until(() => scale() === 1);
    expect(scale()).toBe(1);
  });

  it('takes over the text size Android hands over', () => {
    const page = Object.assign(window, { bqAndroidTextZoom: 150 });
    try {
      followTextSize(page);
      expect(appTextScale()()).toBe(1.5);

      page.bqAndroidTextZoom = 100;
      page.dispatchEvent(new Event(ANDROID_TEXT_ZOOM_EVENT));
      expect(appTextScale()()).toBe(1);
    } finally {
      delete (page as Partial<typeof page>).bqAndroidTextZoom;
    }
  });
});
