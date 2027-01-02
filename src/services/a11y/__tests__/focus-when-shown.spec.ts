import {
  ApplicationRef,
  Injector,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  focusAfterRender,
  focusWhenShown,
  keepInPlace,
  revealAfterRender,
} from '../focus-when-shown';

const frame = () => new Promise((next) => requestAnimationFrame(next));

describe('focusWhenShown', () => {
  let element: HTMLElement;

  beforeEach(() => {
    element = document.createElement('div');
    element.tabIndex = -1;
    document.body.append(element);
  });

  afterEach(() => element.remove());

  it('focuses the control in the shadow root of an Ionic host', () => {
    const button = document.createElement('button');
    element.attachShadow({ mode: 'open' }).append(button);

    focusWhenShown(element);

    expect(element.shadowRoot?.activeElement).toBe(button);
  });

  it('waits until a hidden element is shown', async () => {
    element.hidden = true;

    focusWhenShown(element);
    expect(document.activeElement).not.toBe(element);
    element.hidden = false;
    await new Promise((shown) => requestAnimationFrame(shown));

    expect(document.activeElement).toBe(element);
  });

  it('gives up after the frames it was given', async () => {
    element.hidden = true;

    focusWhenShown(element, 1);
    await new Promise((frame) => requestAnimationFrame(frame));
    await new Promise((frame) => requestAnimationFrame(frame));
    element.hidden = false;
    await new Promise((frame) => requestAnimationFrame(frame));

    expect(document.activeElement).not.toBe(element);
  });
});

describe('focusAfterRender', () => {
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    element = document.createElement('p');
    element.tabIndex = -1;
  });

  afterEach(() => element.remove());

  async function render(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    await frame();
  }

  it('scrolls to its target after the next render, not before', async () => {
    const scroll = spyOn(element, 'scrollIntoView');

    revealAfterRender(TestBed.inject(Injector), () => element);
    expect(scroll).not.toHaveBeenCalled();
    await render();

    expect(scroll).toHaveBeenCalledOnceWith({ block: 'nearest' });
  });

  it('focuses its target after the next render, not before', async () => {
    document.body.append(element);

    focusAfterRender(TestBed.inject(Injector), () => element);
    expect(document.activeElement).not.toBe(element);
    await render();

    expect(document.activeElement).toBe(element);
  });

  it('looks again while the target is not there yet', async () => {
    let shown: HTMLElement | null = null;

    focusAfterRender(TestBed.inject(Injector), () => shown);
    await render();
    document.body.append(element);
    shown = element;
    await frame();

    expect(document.activeElement).toBe(element);
  });

  it('gives up after the frames it was given', async () => {
    let shown: HTMLElement | null = null;

    focusAfterRender(TestBed.inject(Injector), () => shown, 1);
    await render();
    await frame();
    await frame();
    document.body.append(element);
    shown = element;
    await frame();

    expect(document.activeElement).not.toBe(element);
  });
});

describe('keepInPlace', () => {
  let content: HTMLElement;
  let scroller: HTMLElement;
  let above: HTMLElement;
  let tapped: HTMLElement;

  beforeEach(async () => {
    scroller = document.createElement('div');
    scroller.style.cssText = 'height:200px;overflow:auto';
    above = document.createElement('div');
    above.style.height = '100px';
    tapped = document.createElement('button');
    const below = document.createElement('div');
    below.style.height = '900px';
    const page = document.createElement('div');
    page.append(above, tapped, below);
    scroller.append(page);
    content = document.createElement('ion-content');
    Object.assign(content, {
      getScrollElement: () => Promise.resolve(scroller),
    });
    content.append(scroller);
    document.body.append(content);
    // Where other tests have loaded Ionic, it draws its own frame around the page first.
    await (content as Partial<HTMLIonContentElement>).componentOnReady?.();
    await frames(2);
  });
  afterEach(() => content.remove());

  const frames = async (count: number) => {
    for (let frame = 0; frame < count; frame++) {
      await new Promise(requestAnimationFrame);
    }
  };

  for (const [change, height] of [
    ['comes', '180px'],
    ['goes', '40px'],
  ]) {
    it(`scrolls by what ${change} above what was tapped, also some frames later`, async () => {
      scroller.scrollTop = 80;
      const before = tapped.getBoundingClientRect().top;

      keepInPlace(tapped);
      await frames(2);
      above.style.height = height;
      await frames(2);

      expect(tapped.getBoundingClientRect().top).toBeCloseTo(before, 0);
    });
  }

  it('has scrolled by the time a change is painted that comes late in a frame', async () => {
    scroller.scrollTop = 80;
    const before = tapped.getBoundingClientRect().top;
    keepInPlace(tapped);
    await frames(2);

    // Between two frames, so its turn comes after that of the page, as when Ionic draws.
    await new Promise((later) => setTimeout(later));
    await frames(1);
    above.style.height = '180px';
    await new Promise((painted) => setTimeout(painted));

    expect(tapped.getBoundingClientRect().top).toBeCloseTo(before, 0);
  });

  it('does not pull back who scrolls meanwhile, and keeps the new place when more comes', async () => {
    scroller.scrollTop = 80;
    const before = tapped.getBoundingClientRect().top;
    keepInPlace(tapped);
    await frames(2);

    scroller.scrollTop = 140;
    await frames(2);
    expect(scroller.scrollTop).toBe(140);

    above.style.height = '180px';
    await frames(2);
    expect(tapped.getBoundingClientRect().top).toBeCloseTo(before - 60, 0);
  });

  it('takes no scrolling of the page for a wish when it gets too short for a moment', async () => {
    const below = tapped.nextElementSibling as HTMLElement;
    scroller.scrollTop = 80;
    const before = tapped.getBoundingClientRect().top;
    keepInPlace(tapped);
    await frames(2);

    below.style.height = '100px';
    await frames(2);
    expect(scroller.scrollTop).toBeLessThan(80);
    below.style.height = '900px';
    await frames(2);

    expect(tapped.getBoundingClientRect().top).toBeCloseTo(before, 0);
  });

  it('holds alone, and leaves it to the browser again afterwards', async () => {
    keepInPlace(tapped);
    await frames(1);
    expect(getComputedStyle(scroller).overflowAnchor).toBe('none');
    await new Promise((over) => setTimeout(over, 400));
    expect(getComputedStyle(scroller).overflowAnchor).toBe('auto');
  });

  it('keeps only what was tapped last in its place', async () => {
    const between = document.createElement('div');
    const last = document.createElement('button');
    tapped.after(between, last);
    scroller.scrollTop = 80;
    const before = last.getBoundingClientRect().top;
    keepInPlace(tapped);
    keepInPlace(last);
    await frames(2);

    between.style.height = '60px';
    await frames(4);

    expect(last.getBoundingClientRect().top).toBeCloseTo(before, 0);
  });

  it('leaves the page alone where nothing was found', () => {
    expect(() => keepInPlace(null)).not.toThrow();
    expect(() => keepInPlace(document.createElement('p'))).not.toThrow();
  });
});
