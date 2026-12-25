import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  stepFrames,
  type SteppedFrames,
} from '../../../../../test-utils/stepped-frames';
import { oncePerFrame, writeHidden, writeText } from '../frame-writer';

describe('oncePerFrame', () => {
  let frames: SteppedFrames;
  let view: EnvironmentInjector;
  let drawn: number[];
  let newest: number;
  let write: (value: number) => void;

  beforeEach(() => {
    frames = stepFrames();
    view = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    drawn = [];
    const ask = oncePerFrame(() => drawn.push(newest), view.get(DestroyRef));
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

  it('draws nothing once its view is gone, whoever still writes', () => {
    write(1);
    frames.next();
    view.destroy();
    write(2);
    expect(frames.asked()).toBe(0);
  });

  it('does not draw either what waited for a frame as its view went', () => {
    write(1);
    view.destroy();
    frames.next();
    expect(drawn).toEqual([]);
  });
});

describe('what is written into the page', () => {
  let place: HTMLElement;
  let changes: MutationObserver;

  beforeEach(() => {
    place = document.createElement('span');
    changes = new MutationObserver(() => undefined);
    changes.observe(place, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  afterEach(() => changes.disconnect());

  it('goes into an empty place', () => {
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
    writeHidden(place, true);
    changes.takeRecords();
    writeText(place, '31.7');
    writeHidden(place, true);
    expect(changes.takeRecords()).toEqual([]);
  });

  it('can be hidden from a screen reader, and shown to it again', () => {
    writeHidden(place, true);
    expect(place.getAttribute('aria-hidden')).toBe('true');
    writeHidden(place, false);
    expect(place.hasAttribute('aria-hidden')).toBeFalse();
  });
});
