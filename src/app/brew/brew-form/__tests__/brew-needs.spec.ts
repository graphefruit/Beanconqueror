import { TestBed } from '@angular/core/testing';

import { BrewSetup } from '../../../../services/brew-setup.service';
import {
  kitchen,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { tap } from '../../../../test-utils/tap';
import { BrewFormActions } from '../brew-form-actions';
import { BrewFormSave } from '../brew-form-save';
import { BrewFormView } from '../brew-form-view';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

describe('a brew that lacks something', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  const openWith = async (stored: Partial<Kitchen>) => {
    form = new OpenedForm(BrewNewPage, {}, kitchen(stored));
    await form.filled();
  };
  const names = () => {
    const { beans, method, mill } = form.get(BrewFormView).choices();
    return [beans[0].choice, method, mill].map((choice) => choice?.name);
  };
  const focused = () => document.activeElement?.className;

  it('opens with nothing set up, leads to each, and has no "Save"', async () => {
    await openWith({ beans: [], methods: [], mills: [], brews: [] });

    expect(names()).toEqual([
      'Add a bean',
      'Add a preparation',
      'Add a grinder',
    ]);
    expect(form.all('app-form-head app-head-save button').length).toBe(0);
  });

  it('starts nothing, says what comes first and puts the focus there', async () => {
    await openWith({ mills: [] });

    tap(form.find('app-brew-bar'), 'Start timer');
    await form.drawn();

    expect(form.session.pressed).toEqual([]);
    expect(form.messages.texts).toEqual(['BREW_HEAD.ADD_MILL_FIRST']);
    expect(focused()).toContain('mill');
  });

  it('has a row for the grinder that is missing also where the brew has no field for one', async () => {
    const { settings } = kitchen();
    await openWith({
      mills: [],
      settings: {
        ...settings,
        manage_parameters: { ...settings.manage_parameters, mill: false },
      },
    });
    expect(names()[2]).toBe('Add a grinder');
  });

  it('is not saved by hand before it begins, but what was recorded is', async () => {
    await openWith({ mills: [] });
    const save = spyOn(form.get(BrewFormSave), 'save').and.resolveTo(true);

    form.get(BrewFormActions).run({ do: 'save' });
    expect(save).not.toHaveBeenCalled();

    await form.brews({ beverage: 36 });
    form.get(BrewFormActions).run({ do: 'save' });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('opens the form of the first one and goes on with what was set up there', async () => {
    await openWith({ mills: [] });
    const { mills } = kitchen();
    const setup = TestBed.inject(BrewSetup);
    const add = spyOn(setup, 'add').and.callFake(() => {
      form.setUp({ mills });
      return Promise.resolve();
    });

    form.find('app-brew-choice button.mill').click();
    for (let i = 0; i < 40 && names()[2] === 'Add a grinder'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await form.drawn();
    }

    expect(add).toHaveBeenCalledOnceWith('mill');
    expect(names()[2]).toBe(mills[0].name);
  });

  it('starts at once where it has everything', async () => {
    await openWith({});
    tap(form.find('app-brew-bar'), 'Start timer');
    expect(form.session.pressed).toEqual(['start']);
  });
});
