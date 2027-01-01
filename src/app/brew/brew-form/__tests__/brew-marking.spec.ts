import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { BrewMarks } from '../../../../stores/brews/brew-entry-rules';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { BrewFormActions } from '../brew-form-actions';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { OpenedForm } from './opened-form';

const BEST = { ...brewAt(50, { bean: 'kenya' }), best_brew: true };
const FORMER = 'The one before gives up the trophy.';

describe('the mark of the best brew', () => {
  let form: OpenedForm<BrewNewPage | BrewStoredPage>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => form.close());

  const openNew = async (bean: string) => {
    form = new OpenedForm<BrewNewPage>(
      BrewNewPage,
      { bean_preset: { config: { uuid: bean } } },
      kitchen({ brews: [...kitchen().brews, BEST] }),
    );
    await form.filled();
  };
  const mark = (as: keyof BrewMarks, isOn: boolean) =>
    form.get(BrewFormActions).run({ do: 'mark', as, isOn });

  it('says which bean it is for where another brew loses it, above the bar', async () => {
    await openNew('kenya');

    mark('best', true);

    expect(form.messages.texts.length).toBe(1);
    expect(form.messages.texts[0]).toContain(FORMER);
    expect(form.messages.texts[0]).toMatch(/^Best brew with \S/);
    expect(form.messages.above).toEqual([form.find('app-form-foot')]);

    mark('best', false);
    expect(form.messages.texts).toEqual([]);
  });

  it('says nothing where no other has it, nor of a favourite', async () => {
    await openNew('brazil');
    mark('best', true);
    mark('favourite', true);

    expect(form.messages.texts).toEqual([]);
  });

  it('says nothing of a stored one that is the best already', async () => {
    form = new OpenedForm<BrewStoredPage>(
      BrewStoredPage,
      { brew: BEST },
      kitchen({ brews: [...kitchen().brews, BEST] }),
    );
    await form.filled();
    mark('best', false);
    mark('best', true);

    expect(form.messages.texts).toEqual([]);
  });
});
