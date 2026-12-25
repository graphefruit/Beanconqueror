import { TestBed } from '@angular/core/testing';

import { OpenedForm } from '../../__tests__/opened-form';
import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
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
  /** What it has changed is marked once somebody has seen the sheet for that. */
  const chosen = async (choose: (editor: BrewEntryEditor) => void) => {
    const editor = form.get(BrewEntryEditor);
    choose(editor);
    await form.drawn();
    expect(isNew()).toBeFalse();
    editor.choiceTold();
    await form.drawn();
  };

  it('underlines the weight to stop at that another bean has brought, until somebody types one', async () => {
    expect([stop().value, isNew()]).toEqual(['36', false]);

    await chosen((editor) => editor.chooseBean('brazil'));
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
      await chosen((editor) => editor.chooseMethod(method));
      expect([stop().value, isNew()]).toEqual([grams, true]);
    }
  });
});

describe('the first recipe of all in its form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'v60' } } },
      kitchen({ brews: [] }),
    );
    await form.filled();
  });
  afterEach(() => form.close());

  const grindSize = () =>
    form.find<HTMLInputElement>('input[aria-label="Grind Setting"]');
  const dose = () => form.number('Dose');
  const water = () => form.number('Amount of water');
  /** What the row asks for with a box. */
  const boxes = () =>
    form
      .all('app-recipe-row .box input')
      .map(({ ariaLabel }) => ariaLabel.split(',')[0]);
  const FIRST = ['Grind Setting', 'Dose', 'Amount of water'];
  /** The temperature stands in a card until the three are there. */
  const LEFT = ['Brew Temperature'];

  /** Goes into a field, from whichever had the focus, and types there. */
  async function type(field: HTMLInputElement, text: string): Promise<void> {
    tapField(field, 0);
    typeKeys(text);
    await form.drawn();
  }

  it('stays as it is while somebody goes on from its last box into another one', async () => {
    await type(dose(), '18');
    await type(water(), '250');
    await type(grindSize(), '24');
    for (const next of [dose(), grindSize(), water()]) {
      tapField(next, 0);
      await form.drawn();
      expect(next.isConnected).toBeTrue();
      expect(document.activeElement).toBe(next);
      expect(boxes()).toEqual(FIRST);
    }

    await type(dose(), '17');
    expect(form.brew.shown().values.brew_quantity).toBe(250);
    dose().blur();
    await form.drawn();
    expect(boxes()).toEqual(LEFT);
    expect([dose().value, water().value]).toEqual(['17', '250']);
  });

  it('asks again where a number is taken out, but not for a tap on one that is there', async () => {
    await type(dose(), '18');
    await type(water(), '250');
    await type(grindSize(), '24');
    grindSize().blur();
    await form.drawn();
    expect(boxes()).toEqual(LEFT);

    tapField(dose(), 0);
    await form.drawn();
    expect(boxes()).toEqual(LEFT);

    document.execCommand('delete');
    dose().blur();
    await form.drawn();
    expect(boxes()).toEqual(FIRST);
  });
});
