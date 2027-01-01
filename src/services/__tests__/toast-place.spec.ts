import { footEdge, keepAtFoot } from '../toast-place';

describe('the place of a short message', () => {
  const made: HTMLElement[] = [];

  /** An element across the screen that begins this far above its lower edge. */
  function place(
    tag: string,
    above: number,
    parent: HTMLElement = document.body,
  ): HTMLElement {
    const element = document.createElement(tag);
    element.style.cssText = `position: fixed; display: block; inset: auto 0 0; height: ${above}px`;
    // A dialog of Ionic, where that is there, hides itself and what lies in it.
    element.style.setProperty('display', 'block', 'important');
    element.shadowRoot?.append(document.createElement('slot'));
    parent.append(element);
    made.push(element);
    return element;
  }

  const fromBelow = (edge: number) => Math.round(window.innerHeight - edge);

  beforeEach(() => {
    // Another test may have left its keyboard open, with the height of its page.
    window.dispatchEvent(new Event('keyboardWillHide'));
    // What other tests have left on the page would count as a foot, or lie over it.
    document
      .querySelectorAll('ion-modal, ion-footer, ion-tab-bar, app-add-button')
      .forEach((left) => left.remove());
  });

  afterEach(() => {
    window.dispatchEvent(new Event('keyboardWillHide'));
    made.splice(0).forEach((element) => element.remove());
  });

  it('is above the bar of the tabs, a "+" and the foot of the page, whatever is highest', () => {
    expect(fromBelow(footEdge())).toBe(0);
    place('ion-tab-bar', 56);
    expect(fromBelow(footEdge())).toBe(56);
    place('ion-footer', 70);
    expect(fromBelow(footEdge())).toBe(70);
    // Away it comes back as soon as the list scrolls up.
    place('app-add-button', 130).classList.add('away');
    expect(fromBelow(footEdge())).toBe(130);
  });

  it('is above what a form names', () => {
    const own = place('div', 90);
    expect(fromBelow(footEdge(own))).toBe(90);
  });

  it('leaves out what is on a page below', () => {
    const below = place('div', 200);
    below.className = 'ion-page-hidden';
    place('ion-footer', 80, below);

    expect(fromBelow(footEdge())).toBe(0);
  });

  it('counts only the keys of a dialog on top, not of one that is closing', () => {
    place('ion-tab-bar', 56);
    const sheet = place('ion-modal', 200);
    expect(fromBelow(footEdge())).toBe(0);
    place('ion-footer', 72, sheet);
    expect(fromBelow(footEdge())).toBe(72);

    // Ionic takes the touches from it while it slides away.
    sheet.style.pointerEvents = 'none';
    expect(fromBelow(footEdge())).toBe(56);
  });

  it('is above the keyboard, which lies over the page', () => {
    place('ion-tab-bar', 56);
    window.dispatchEvent(
      Object.assign(new Event('keyboardWillShow'), { keyboardHeight: 150 }),
    );
    expect(fromBelow(footEdge())).toBe(150);

    window.dispatchEvent(new Event('keyboardWillHide'));
    expect(fromBelow(footEdge())).toBe(56);
  });

  it('is on the edge of a page that was made smaller for the keyboard, also as that changes', () => {
    const height = spyOnProperty(window, 'innerHeight').and.returnValue(844);
    spyOnProperty(window.visualViewport, 'height').and.returnValue(844);
    const keyboard = (keyboardHeight: number) =>
      window.dispatchEvent(
        Object.assign(new Event('keyboardWillShow'), { keyboardHeight }),
      );
    keyboard(336);
    expect(footEdge()).toBe(508);

    height.and.returnValue(508);
    expect(footEdge()).toBe(508);
    keyboard(336);
    expect(footEdge()).toBe(508);
    keyboard(290);
    height.and.returnValue(554);
    expect(footEdge()).toBe(554);
  });

  it('stays 12 above it as it changes, until it is gone', () => {
    const toast = document.createElement('div');
    const bottom = () => toast.style.getPropertyValue('--bq-toast-bottom');
    place('ion-tab-bar', 56);
    const form = place('ion-modal', 300);
    const leave = keepAtFoot(toast);
    expect(bottom()).toBe('calc(12px + var(--ion-safe-area-bottom, 0px))');

    // The form was saved: the list with its tabs shows below the message.
    form.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
    expect(bottom()).toBe('68px');

    form.remove();
    window.dispatchEvent(
      Object.assign(new Event('keyboardWillShow'), { keyboardHeight: 150 }),
    );
    expect(bottom()).toBe('162px');

    leave();
    window.dispatchEvent(new Event('keyboardWillHide'));
    expect(bottom()).toBe('162px');
  });
});
