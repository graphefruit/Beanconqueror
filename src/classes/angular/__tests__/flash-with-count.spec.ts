import { signal } from '@angular/core';

import { flashWithCount } from '../flash-with-count';

describe('flashWithCount', () => {
  it('goes on with each further count and off again by hand', () => {
    const count = signal<number | undefined>(undefined);
    const flashes = flashWithCount(count);
    expect(flashes()).toBeFalse();

    count.set(1);
    expect(flashes()).toBeTrue();
    flashes.set(false);
    expect(flashes()).toBeFalse();

    count.set(2);
    expect(flashes()).toBeTrue();
    count.set(undefined);
    expect(flashes()).toBeFalse();
  });

  it('leaves a number alone that was drawn with its count', () => {
    const flashes = flashWithCount(signal(3));

    expect(flashes()).toBeFalse();
  });
});
