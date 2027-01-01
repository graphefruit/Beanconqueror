import { choiceKey, weightKey } from '../choice-key';

describe('the rows of what a brew is made with', () => {
  const page = document.createElement('div');
  const row = (kind: string, rest = '') =>
    `<div class="bean-row"><app-brew-choice><button class="${kind}"></button></app-brew-choice>${rest}</div>`;
  const key = (at: number) => page.querySelectorAll('button')[at];

  it('are found by what they are, and of several beans by its place', () => {
    page.innerHTML = row('bean') + row('bean') + row('mill');
    expect(choiceKey(page, 'bean')).toBe(key(0));
    expect(choiceKey(page, 'bean', 1)).toBe(key(1));
    // One that has gone meanwhile.
    expect(choiceKey(page, 'bean', 5)).toBe(key(0));
    expect(choiceKey(page, 'mill')).toBe(key(2));
    expect(choiceKey(page, 'method')).toBeNull();
  });

  it('lead to the first weight of a bean that can be typed, else to the bean', () => {
    page.innerHTML =
      row('bean') + row('bean', '<input readonly /><input id="dose" />');
    expect(weightKey(page, 1)?.id).toBe('dose');
    expect(weightKey(page, 0)).toBe(key(0));
    page.innerHTML = '';
    expect(weightKey(page, 0)).toBeNull();
  });
});
