import { listPlace, typeaheadLimit, visibleSpan } from '../list-place';

describe('typeaheadLimit', () => {
  const cases: [number, number][] = [
    [1, 8],
    [1.3, 8],
    [1.99, 8],
    [2, 4],
    [3.1, 4],
  ];
  for (const [scale, limit] of cases) {
    it(`shows ${limit} at a text size of ${scale * 100} %`, () => {
      expect(typeaheadLimit(scale)).toBe(limit);
    });
  }
});

describe('listPlace', () => {
  const view = { top: 100, bottom: 500 };

  it('opens below the field where the list fits there', () => {
    expect(listPlace({ top: 150, bottom: 200 }, view, 200)).toEqual({
      above: false,
      room: 300,
    });
  });

  it('opens above a field low on the screen, as high as the room there', () => {
    expect(listPlace({ top: 400, bottom: 450 }, view, 200)).toEqual({
      above: true,
      room: 300,
    });
  });

  it('stays below where it fits nowhere and below has more room', () => {
    expect(listPlace({ top: 250, bottom: 300 }, view, 400)).toEqual({
      above: false,
      room: 200,
    });
  });
});

describe('visibleSpan', () => {
  it('is the content of the page where the field is in one', () => {
    const content = document.createElement('ion-content');
    content.style.cssText =
      'display: block; position: fixed; top: 40px; height: 100px;';
    const field = content.appendChild(document.createElement('input'));
    document.body.appendChild(content);

    expect(visibleSpan(field)).toEqual({ top: 40, bottom: 140 });
    content.remove();
  });

  it('is the visible window elsewhere', () => {
    const viewport = window.visualViewport;
    expect(visibleSpan(document.body)).toEqual({
      top: viewport.offsetTop,
      bottom: viewport.offsetTop + viewport.height,
    });
  });
});
