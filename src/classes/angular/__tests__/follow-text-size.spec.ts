import { followTextSize } from '../follow-text-size';
import {
  ANDROID_TEXT_ZOOM_EVENT,
  appTextScale,
  refreshTextScale,
} from '../text-scale';

describe('followTextSize', () => {
  let box: Element | undefined;

  function resetTextSize(): void {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  }

  beforeEach(resetTextSize);

  afterEach(() => {
    box?.remove();
    resetTextSize();
  });

  async function until(done: () => boolean): Promise<void> {
    for (let frame = 0; frame < 30 && !done(); frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  it('measures the text size anew when the system changes it, without an event', async () => {
    const scale = appTextScale();
    expect(scale()).toBe(1);

    const before = [...document.body.children];
    followTextSize(window);
    box = [...document.body.children].find((one) => !before.includes(one));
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
