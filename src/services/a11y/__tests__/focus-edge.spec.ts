import { focusEdge } from '../focus-edge';

describe('focusEdge', () => {
  let place: HTMLElement;

  beforeEach(() => {
    place = document.createElement('div');
    document.body.append(place);
  });

  afterEach(() => place.remove());

  /** The control with the focus, through the shadow root of its host. */
  function focused(): string | undefined {
    const { activeElement } = document;
    return (activeElement?.shadowRoot?.activeElement ?? activeElement)
      ?.textContent;
  }

  it('focuses the first or the last control that Tab reaches', () => {
    place.innerHTML = `
      <h1 tabindex="-1">Title</h1>
      <button>First</button><input /><span tabindex="0">Last</span>
      <button tabindex="-1">By arrow keys only</button>`;

    expect(focusEdge(place, 'first')).toBeTrue();
    expect(focused()).toBe('First');
    expect(focusEdge(place, 'last')).toBeTrue();
    expect(focused()).toBe('Last');
  });

  it('passes over what cannot be used or seen', () => {
    place.innerHTML = `
      <button disabled>Off</button><div inert><button>Behind</button></div>
      <button>First</button><button>Last</button>
      <button style="display: none">Hidden</button>`;

    focusEdge(place, 'first');
    expect(focused()).toBe('First');
    focusEdge(place, 'last');
    expect(focused()).toBe('Last');
  });

  it('focuses the button in the shadow root of an Ionic host', () => {
    const host = document.createElement('div');
    const button = document.createElement('button');
    button.textContent = 'Inside';
    host.attachShadow({ mode: 'open' }).append(button);
    place.append(host);

    expect(focusEdge(place, 'last')).toBeTrue();
    expect(focused()).toBe('Inside');
  });

  it('focuses the first or the last button that a message draws in its shadow root', () => {
    const shadow = place.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<button>Undo</button><button>Close</button>';

    expect(focusEdge(shadow, 'first')).toBeTrue();
    expect(focused()).toBe('Undo');
    expect(focusEdge(shadow, 'last')).toBeTrue();
    expect(focused()).toBe('Close');
  });

  it('tells when nothing there takes the focus', () => {
    place.innerHTML = '<p>Words</p><button hidden>Hidden</button>';

    expect(focusEdge(place, 'first')).toBeFalse();
  });
});
