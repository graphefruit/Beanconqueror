import type { IBrew } from '../../../../interfaces/brew/iBrew';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { BrewFormActions } from '../brew-form-actions';
import { BrewStoredPage } from '../brew-stored.page';
import { OpenedForm } from './opened-form';

const STORED = {
  ...brewAt(50, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_weight: 18,
    brew_time: 28,
    brew_beverage_quantity: 36.4,
  }),
  attachments: [],
} as unknown as IBrew;

describe('the page of a stored brew', () => {
  let form: OpenedForm<BrewStoredPage>;

  beforeEach(() => {
    runFramesAtOnce();
    form = new OpenedForm(
      BrewStoredPage,
      { brew: STORED },
      kitchen({ brews: [{ ...STORED }] }),
    );
  });

  afterEach(() => form.close());

  it('opens the brew as it was made, with nothing to lose', async () => {
    await form.filled();

    expect(form.all('h1').map(({ textContent }) => textContent)).toEqual([
      'Edit brew',
    ]);
    expect(form.session.options?.mode.stored).toBeTrue();
    expect(form.session.state().phase).toBe('done');
    expect(form.find('app-result-plate').textContent).toContain('36,4');
    expect(form.brew.isBegun()).toBeFalse();
    expect(form.tracked).toEqual(['EDIT']);
  });

  it('can only be saved with its bar, and shows no devices until it is recorded anew', async () => {
    await form.filled();
    expect(form.all('app-brew-bar button').length).toBe(1);
    expect(form.all('app-form-head .head-save').length).toBe(0);
    expect(form.all('app-measuring-card').length).toBe(0);

    form.get(BrewFormActions).run({ do: 'press', action: 'reset' });
    form.session.reset();
    await form.drawn();

    expect(form.session.pressed).toEqual(['reset']);
    expect(form.find('app-brew-plate').textContent).toContain('18');
    expect(form.brew.shown().values.brew_beverage_quantity).toBe(0);
  });

  it('says below its title when that was, a key to its date', async () => {
    await form.filled();
    let opened = 0;
    form.find('app-head-line').addEventListener('click', () => opened++);

    form.find('app-head-line button').click();

    expect(form.find('app-head-line').textContent?.trim()).not.toBe('');
    expect(opened).toBe(1);
  });

  it('has the blocks of a redesigned page, as that of a new one', () => {
    expect(form.element.classList).toContain('bq-page');
  });

  it('closes with ✕', async () => {
    await form.filled();

    tap(form.find('app-form-head'), 'Close');

    expect(form.closed).toBe(1);
  });
});
