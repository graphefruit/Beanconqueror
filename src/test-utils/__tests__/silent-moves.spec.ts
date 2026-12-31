import { useSilentMoves } from '../silent-moves';

describe('a field that goes silently', () => {
  const told: string[] = [];
  let page: HTMLElement;
  let field: HTMLInputElement;

  useSilentMoves();

  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML = '<p><input></p><p></p>';
    field = page.querySelector('input');
    for (const type of ['blur', 'focusout']) {
      field.addEventListener(type, () => told.push(type));
    }
    document.body.append(page);
    told.length = 0;
    field.focus();
  });
  afterEach(() => page.remove());

  it('tells nothing as it is moved or taken away, but has lost the focus', () => {
    const [, other] = page.children;
    other.appendChild(field);
    expect(document.activeElement).toBe(document.body);
    expect(field.parentElement).toBe(other as HTMLElement);

    field.focus();
    page.children[0].insertBefore(field, null);
    field.focus();
    field.remove();

    expect(document.activeElement).toBe(document.body);
    expect(told).toEqual([]);
  });

  it('still tells that somebody has left it', () => {
    field.blur();

    expect(told).toEqual(['blur', 'focusout']);
  });
});
