import {
  ApplicationRef,
  Injector,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  focusAfterRender,
  focusWhenShown,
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
