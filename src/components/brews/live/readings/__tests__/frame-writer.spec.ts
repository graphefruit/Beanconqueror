import type { DestroyRef } from '@angular/core';

import {
  stepFrames,
  type SteppedFrames,
} from '../../../../../test-utils/stepped-frames';
import { oncePerFrame, writeText } from '../frame-writer';

describe('oncePerFrame', () => {
  let frames: SteppedFrames;
  let destroy: () => void;
  let drawn: number[];
  let newest: number;
  let write: (value: number) => void;

  beforeEach(() => {
    frames = stepFrames();
    const view: Pick<DestroyRef, 'onDestroy'> = {
      onDestroy: (callback) => {
        destroy = callback;
        return () => undefined;
      },
    };
    drawn = [];
    const ask = oncePerFrame(() => drawn.push(newest), view as DestroyRef);
    write = (value) => {
      newest = value;
      ask();
    };
  });

  it('draws once for a frame, with the newest of what has come', () => {
    write(1);
    write(2);
    write(3);
    expect(drawn).withContext('nothing before the frame').toEqual([]);
    frames.next();
    expect(drawn).toEqual([3]);
  });

  it('asks for no frame while nothing comes', () => {
    write(1);
    frames.next();
    expect(frames.asked()).toBe(0);
    write(2);
    frames.next();
    expect(drawn).toEqual([1, 2]);
  });

  it('draws nothing once its view is gone', () => {
    write(1);
    destroy();
    frames.next();
    expect(drawn).toEqual([]);
  });
});

describe('writeText', () => {
  let place: HTMLElement;
  let changes: MutationObserver;

  beforeEach(() => {
    place = document.createElement('span');
    changes = new MutationObserver(() => undefined);
    changes.observe(place, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  afterEach(() => changes.disconnect());

  it('writes into an empty place', () => {
    writeText(place, '31.7');
    expect(place.textContent).toBe('31.7');
  });

  it('changes the text that stands there, and takes no other in its place', () => {
    writeText(place, '31.7');
    const text = place.firstChild;
    writeText(place, '31.9');
    expect(place.textContent).toBe('31.9');
    expect(place.firstChild).toBe(text);
  });

  it('leaves the page alone where the same stands there already', () => {
    writeText(place, '31.7');
    changes.takeRecords();
    writeText(place, '31.7');
    expect(changes.takeRecords()).toEqual([]);
  });
});
