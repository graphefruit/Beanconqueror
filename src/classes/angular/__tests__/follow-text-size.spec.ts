import { followTextSize } from '../follow-text-size';
import { appTextScale, refreshTextScale } from '../text-scale';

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
    followTextSize(document);
    box = [...document.body.children].find((one) => !before.includes(one));
    // As iOS does it: the root font grows while the app is open.
    document.documentElement.style.fontSize = '200%';
    await until(() => scale() === 2);
    expect(scale()).toBe(2);

    document.documentElement.style.fontSize = '';
    await until(() => scale() === 1);
    expect(scale()).toBe(1);
  });
});
