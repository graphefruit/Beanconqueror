import { leaveField } from '../leave-field';

describe('leaving a field', () => {
  let host: HTMLElement;
  let outside: HTMLInputElement;

  beforeEach(() => {
    host = document.createElement('div');
    host.innerHTML =
      '<input id="number"><textarea id="note"></textarea><button id="key">Key</button>';
    outside = document.createElement('input');
    document.body.append(host, outside);
  });

  afterEach(() => {
    host.remove();
    outside.remove();
  });

  /** What was told of a field that had the focus. */
  function toldAfterLeaving(field: HTMLElement): string[] {
    const told: string[] = [];
    field.addEventListener('blur', () => told.push('left'));
    field.focus();
    expect(document.activeElement).toBe(field);

    leaveField(host);
    return told;
  }

  const find = (id: string) => host.querySelector<HTMLElement>(`#${id}`);

  it('has it tell at once what was typed there', () => {
    expect(toldAfterLeaving(find('number'))).toEqual(['left']);
    expect(toldAfterLeaving(find('note'))).toEqual(['left']);
  });

  it('leaves the focus on a key, from which the keyboard goes on', () => {
    expect(toldAfterLeaving(find('key'))).toEqual([]);
    expect(document.activeElement).toBe(find('key'));
  });

  it('leaves the fields of others alone', () => {
    expect(toldAfterLeaving(outside)).toEqual([]);
    expect(document.activeElement).toBe(outside);
  });
});
