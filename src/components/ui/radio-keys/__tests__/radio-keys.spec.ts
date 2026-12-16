import { radioKeyTarget } from '../radio-keys';

describe('radioKeyTarget', () => {
  let button: HTMLButtonElement;

  function press(key: string, at: number, count = 3): number | undefined {
    let target: number | undefined;
    button.addEventListener(
      'keydown',
      (event) => (target = radioKeyTarget(event, at, count)),
      { once: true },
    );
    button.dispatchEvent(new KeyboardEvent('keydown', { key }));
    return target;
  }

  beforeEach(() => {
    button = document.createElement('button');
    document.body.append(button);
  });

  afterEach(() => button.remove());

  it('moves forward with right and down, back with left and up, round at the ends', () => {
    expect(press('ArrowRight', 0)).toBe(1);
    expect(press('ArrowDown', 2)).toBe(0);
    expect(press('ArrowLeft', 0)).toBe(2);
    expect(press('ArrowUp', 1)).toBe(0);
  });

  it('swaps left and right in right-to-left text, not up and down', () => {
    button.dir = 'rtl';

    expect(press('ArrowRight', 0)).toBe(2);
    expect(press('ArrowLeft', 0)).toBe(1);
    expect(press('ArrowDown', 0)).toBe(1);
  });

  it('leaves other keys and an empty group alone', () => {
    expect(press('Enter', 0)).toBeUndefined();
    expect(press('ArrowRight', 0, 0)).toBeUndefined();
  });
});
