import { ElementRef } from '@angular/core';

import { chooseByKey, radioKeyTarget, radioTabStop } from '../radio-keys';

describe('radioKeyTarget', () => {
  let button: HTMLButtonElement;

  function press(
    key: string,
    at: number,
    count = 3,
    keys: Parameters<typeof radioKeyTarget>[3] = {},
  ): number | undefined {
    let target: number | undefined;
    button.addEventListener(
      'keydown',
      (event) => (target = radioKeyTarget(event, at, count, keys)),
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

  it('keeps left and right in right-to-left text where asked, as a list down the page does', () => {
    button.dir = 'rtl';

    expect(press('ArrowRight', 0, 3, { rtl: false })).toBe(1);
  });

  it('leaves other keys and an empty group alone', () => {
    expect(press('Enter', 0)).toBeUndefined();
    expect(press('ArrowRight', 0, 0)).toBeUndefined();
  });

  it('goes to the ends with Home and End where asked', () => {
    expect(press('Home', 2)).toBeUndefined();
    expect(press('Home', 2, 3, { homeEnd: true })).toBe(0);
    expect(press('End', 0, 3, { homeEnd: true })).toBe(2);
  });

  it('leaves up and down to the page where asked, as tabs do', () => {
    expect(press('ArrowDown', 0, 3, { upDown: false })).toBeUndefined();
    expect(press('ArrowRight', 0, 3, { upDown: false })).toBe(1);
  });

  it('lets Tab reach the chosen value, else the first', () => {
    expect(radioTabStop(['a', 'b'], 'b')).toBe('b');
    expect(radioTabStop(['a', 'b'], null)).toBe('a');
    expect(radioTabStop([], 'a')).toBeUndefined();
  });

  it('chooses and focuses the option an arrow key moves to', () => {
    const other = document.createElement('button');
    document.body.append(other);
    const chosen: string[] = [];
    const keys = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      Object.defineProperty(event, 'target', { value: button });
      chooseByKey(event, 0, ['a', 'b'], (value) => chosen.push(value), [
        new ElementRef(button),
        new ElementRef(other),
      ]);
      return event.defaultPrevented;
    };

    expect(keys('ArrowRight')).toBeTrue();
    expect(keys('x')).toBeFalse();
    expect(chosen).toEqual(['b']);
    expect(document.activeElement).toBe(other);
    other.remove();
  });
});
