import { IonContent } from '@ionic/angular';

import {
  bringIntoView,
  revealCard,
  revealDistance,
  rowDistance,
} from '../reveal-card';

describe('revealDistance', () => {
  const view = { top: 100, bottom: 800 };

  it('does not scroll a card that ends above the room of the "+"', () => {
    expect(revealDistance({ top: 300, bottom: 700 }, view)).toBe(0);
  });

  it('scrolls an opened card up until it ends 88 above the bottom', () => {
    expect(revealDistance({ top: 500, bottom: 760 }, view)).toBe(48);
  });

  it('keeps the top of a card in view that is higher than the list', () => {
    // It would have to move 588 up to end above the "+"; its top stays 8 below the top.
    expect(revealDistance({ top: 300, bottom: 1300 }, view)).toBe(192);
    expect(revealDistance({ top: 104, bottom: 1300 }, view)).toBe(0);
  });
});

describe('revealCard', () => {
  function content(scrollBy: jasmine.Spy): IonContent {
    const scroller = document.createElement('div');
    spyOn(scroller, 'getBoundingClientRect').and.returnValue({
      top: 100,
      bottom: 800,
    } as DOMRect);
    return {
      getScrollElement: () => Promise.resolve(scroller),
      scrollByPoint: scrollBy,
    } as unknown as IonContent;
  }

  function card(top: number, bottom: number): Element {
    const element = document.createElement('div');
    spyOn(element, 'getBoundingClientRect').and.returnValue({
      top,
      bottom,
    } as DOMRect);
    return element;
  }

  it('scrolls by the distance, without motion where motion is reduced', async () => {
    const scrollBy = jasmine.createSpy('scrollByPoint').and.resolveTo();

    await revealCard(content(scrollBy), card(500, 760), true);
    await revealCard(content(scrollBy), card(500, 760), false);

    expect(scrollBy.calls.allArgs()).toEqual([
      [0, 48, 200],
      [0, 48, 0],
    ]);
  });

  it('does not scroll when nothing is hidden, or without a card', async () => {
    const scrollBy = jasmine.createSpy('scrollByPoint').and.resolveTo();

    await revealCard(content(scrollBy), card(300, 700), true);
    await revealCard(content(scrollBy), null, true);
    await revealCard(undefined, card(500, 760), true);

    expect(scrollBy).not.toHaveBeenCalled();
  });
});

describe('rowDistance', () => {
  const view = { top: 100, bottom: 600 };

  it('scrolls a row up or down until it is in view, and not where it is', () => {
    expect(rowDistance({ top: 300, bottom: 400 }, view)).toBe(0);
    expect(rowDistance({ top: 560, bottom: 640 }, view)).toBe(40);
    expect(rowDistance({ top: -800, bottom: -700 }, view)).toBe(-900);
  });

  it('shows a row higher than the view from its top', () => {
    expect(rowDistance({ top: 300, bottom: 900 }, view)).toBe(200);
  });
});

describe('bringIntoView', () => {
  let scroller: HTMLElement;
  let content: IonContent;

  beforeEach(() => {
    scroller = document.createElement('div');
    scroller.style.cssText =
      'position: fixed; top: 0; left: 0; width: 200px; height: 400px; overflow: auto';
    scroller.innerHTML =
      '<div style="height: 1000px"></div><p style="height: 50px; margin: 0"></p><div style="height: 1000px"></div>';
    document.body.append(scroller);
    content = {
      getScrollElement: () => Promise.resolve(scroller),
    } as unknown as IonContent;
  });

  afterEach(() => scroller.remove());

  const row = () => scroller.querySelector('p');
  const goTo = () => undefined;
  /** What is above the row gets higher, and the row moves down. */
  const growsIn = (ms: number) =>
    new Promise<void>((resolve) =>
      setTimeout(() => {
        scroller.querySelector('div').style.height = '1500px';
        resolve();
      }, ms),
    );

  it('asks the list for a row again until it is drawn', async () => {
    const place = scroller.querySelector('p');
    place.remove();
    let asked = 0;
    await bringIntoView(content, row, () => {
      // The first times the rows above are not measured yet, and it ends beside the row.
      if (++asked === 3) {
        scroller.firstElementChild.after(place);
      }
    });

    expect(asked).toBe(3);
    const { top, bottom } = row().getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(8);
    expect(bottom).toBeLessThanOrEqual(400 - 88);
  });

  it('keeps a row in view that moves while the list still draws', async () => {
    setTimeout(
      () => (scroller.querySelector('div').style.height = '1500px'),
      100,
    );
    await bringIntoView(content, row, goTo);

    const { top, bottom } = row().getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(8);
    expect(bottom).toBeLessThanOrEqual(400 - 88);
  });

  it('keeps it above a message that comes meanwhile', async () => {
    const messages = spyOn(document, 'querySelectorAll').and.callThrough();
    const wrapper = { getBoundingClientRect: () => ({ top: 200, height: 60 }) };
    setTimeout(
      () =>
        messages
          .withArgs('ion-toast')
          .and.returnValue([
            { shadowRoot: { querySelector: () => wrapper } },
          ] as unknown as NodeListOf<Element>),
      100,
    );
    await bringIntoView(content, row, goTo);

    expect(row().getBoundingClientRect().bottom).toBeLessThanOrEqual(192);
  });

  it('takes no hold-up of the page for a list that stands still', async () => {
    let heldUp = 0;
    const now = performance.now.bind(performance);
    spyOn(performance, 'now').and.callFake(() => now() + heldUp);
    setTimeout(() => (heldUp = 1000), 50);
    const grown = growsIn(150);
    await bringIntoView(content, row, goTo);
    await grown;

    expect(row().getBoundingClientRect().bottom).toBeLessThanOrEqual(400 - 88);
  });

  it('counts only frames in which the page was drawn', async () => {
    let passed = 0;
    const now = performance.now.bind(performance);
    spyOn(performance, 'now').and.callFake(() => now() + passed);
    // All the frames missed are called in one go.
    spyOn(window, 'requestAnimationFrame').and.callFake((call) => {
      passed += 16;
      queueMicrotask(() => call(passed));
      return 0;
    });
    const grown = growsIn(50);
    await bringIntoView(content, row, goTo);
    await grown;

    expect(row().getBoundingClientRect().bottom).toBeLessThanOrEqual(400 - 88);
  });

  it('leaves the list to the user who scrolls it', async () => {
    setTimeout(() => {
      scroller.dispatchEvent(new Event('wheel'));
      scroller.scrollTop = 0;
    }, 100);
    await bringIntoView(content, row, goTo);

    expect(scroller.scrollTop).toBe(0);
  });
});
