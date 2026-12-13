import { IonContent } from '@ionic/angular';

import { revealCard, revealDistance } from '../reveal-card';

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
