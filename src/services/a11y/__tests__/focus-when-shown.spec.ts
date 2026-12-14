import { focusWhenShown } from '../focus-when-shown';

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
