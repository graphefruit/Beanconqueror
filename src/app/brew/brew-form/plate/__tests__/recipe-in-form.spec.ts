import { TestBed } from '@angular/core/testing';

import { OpenedForm } from '../../__tests__/opened-form';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  brewAt,
  espresso,
  kitchen,
  settings,
} from '../../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { StandInMachine } from '../../../../../test-utils/stand-in-machine';
import { BrewEntryEditor } from '../../brew-entry-editor';
import { BrewNewPage } from '../../brew-new.page';
import { MACHINE_OF_BREW } from '../../form-machine';

const type = PreparationDeviceType.SANREMO_YOU;
/** Each bean begins with the weight of its own last brew. */
const MACHINE = { type, customParams: { stopWeightStart: 'bean' } };
/** It ends the espresso that no machine ends. */
const WEBHOOK = {
  brew_by_weight_webhook: {
    active: true,
    url: 'http://plug.local',
    defaultTargetWeight: 30,
  },
};

/** An espresso that the machine has ended at this weight. */
const madeWith = (at: number, bean: string, stopAtWeight: number) => ({
  ...brewAt(at, {
    bean,
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_weight: 18,
  }),
  preparationDeviceBrew: {
    type,
    params: {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight,
    },
  },
});

describe('the recipe on the plate of a form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    const machine = new StandInMachine();
    machine.answers(type);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    form = new OpenedForm(
      BrewNewPage,
      { bean_preset: { config: { uuid: 'kenya' } } },
      kitchen({
        settings: settings(true, WEBHOOK as object),
        methods: [
          espresso({ connectedPreparationDevice: MACHINE } as never),
          espresso({ name: 'lever', config: { uuid: 'lever' } } as never),
        ],
        brews: [madeWith(10, 'brazil', 40), madeWith(20, 'kenya', 36)],
      }),
    );
    await form.filled();
  });
  afterEach(() => form.close());

  const stop = () => form.number('Stop at weight');
  const isNew = () => stop().closest('.fresh') !== null;

  it('underlines the weight to stop at that another bean has brought, until somebody types one', async () => {
    expect([stop().value, isNew()]).toEqual(['36', false]);

    form.get(BrewEntryEditor).chooseBean('brazil');
    await form.drawn();
    expect([stop().value, isNew()]).toEqual(['40', true]);

    form.get(BrewEntryEditor).setTarget('41');
    await form.drawn();
    expect([stop().value, isNew()]).toEqual(['41', false]);
  });

  it('underlines the one of the webhook as well, and that of the machine on the way back', async () => {
    for (const [method, grams] of [
      ['lever', '30'],
      ['espresso', '36'],
    ] as const) {
      form.get(BrewEntryEditor).chooseMethod(method);
      await form.drawn();
      expect([stop().value, isNew()]).toEqual([grams, true]);
    }
  });
});
