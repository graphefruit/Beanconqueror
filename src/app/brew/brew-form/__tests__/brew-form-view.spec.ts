import { TestBed } from '@angular/core/testing';

import { BluetoothTypes, ScaleType } from '../../../../classes/devices/types';
import {
  tapField,
  typeKeys,
} from '../../../../components/ui/select-on-focus/__tests__/tap-field';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { sentenceText } from '../../../../interfaces/i18n/sentence';
import {
  brewAt,
  BREWS,
  espresso,
  kitchen,
  settings,
  type Kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import {
  FakePressure,
  FakeScale,
} from '../../../../stores/devices/__tests__/fake-devices';
import { DeviceState } from '../../../../stores/devices/device-state';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { newParams } from '../../machines/new-params';
import { BrewEntryEditor } from '../brew-entry-editor';
import { BrewFormBar } from '../brew-form-bar';
import { BrewFormChart } from '../brew-form-chart';
import { BrewFormDevices } from '../brew-form-devices';
import { BrewFormFacts } from '../brew-form-facts';
import { BrewFormView } from '../brew-form-view';
import { BrewNewPage } from '../brew-new.page';
import { MACHINE_OF_BREW } from '../form-machine';
import { LiveLayer } from '../live-layer';
import { OpenedForm } from './opened-form';

const SCALE = {
  scale_id: 'mine',
  scale_type: ScaleType.LUNAR,
  known_bluetooth_devices: [
    {
      kind: BluetoothTypes.SCALE,
      id: 'mine',
      type: ScaleType.LUNAR,
      name: 'LUNAR-1',
      label: 'Lunar',
      last_connected: 0,
      platform: '',
    },
  ],
};

describe('what the parts of the form are given', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => form.close());

  const opened = async (method: string, stored: Partial<Kitchen> = {}) => {
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: method } } },
      kitchen(stored),
    );
    await form.drawn();
    return form.get(BrewFormView);
  };
  const cards = () =>
    form
      .get(BrewFormView)
      .cards()
      .map(({ card }) => card);

  it('is a row for each bean with its dose, in the same place for a single one', async () => {
    const view = await opened('espresso');
    const doses = () =>
      view
        .choices()
        .beans.map(({ choice, amounts }) => [
          choice.name,
          amounts.at(-1)?.text,
        ]);
    expect(doses().length).toBe(1);
    expect(doses()[0][0]).toBe('kenya');
    expect(view.choices().sums.together).toBeUndefined();

    form.get(BrewEntryEditor).addBean('brazil');
    form.get(BrewEntryEditor).type('grind_weight', '10', 0);

    expect(cards()).not.toContain('beans');
    expect(doses()).toEqual([
      ['kenya', '10'],
      ['brazil', ''],
    ]);
    expect(view.choices().sums.together?.at(-1)?.text).toBe('10\u00a0g');

    form.session.stop();
    expect(cards()).toContain('beans');
  });

  it('keeps the grams of beans that are gone, each in its own place', async () => {
    const view = await opened('espresso');
    form.get(BrewEntryEditor).put('bean_type', {
      bean: 'kenya',
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'gone', grind_weight: 5 },
        { bean: 'gone-too', grind_weight: 3 },
      ],
    });
    form.get(BrewEntryEditor).type('grind_weight', '18');
    form.get(BrewEntryEditor).weighBean(1, 'grind_weight', 5);

    const { beans } = view.choices();
    expect(beans.map(({ choice }) => choice.state)).toEqual([
      'chosen',
      'missing',
      'missing',
    ]);
    expect(beans.map(({ amounts }) => amounts.at(-1)?.text)).toEqual(
      form.brew
        .entry()
        .draft.values.bean_parts?.map(({ grind_weight }) =>
          String(grind_weight),
        ),
    );
  });

  it('says of a grinder that it is new with a bean only where it is', async () => {
    const used = {
      bean: 'kenya',
      mill: 'niche',
      method_of_preparation: 'espresso',
      config: { uuid: 'used', unix_timestamp: 5 },
    };
    const noteWith = async (brews: object[]) => {
      const view = await opened('espresso', { brews: brews as never });
      form.get(BrewEntryEditor).chooseBean('kenya');
      form.get(BrewEntryEditor).chooseMill('niche');
      const note = view.choices().mill?.notes.map(({ text }) => text);
      form.close();
      TestBed.resetTestingModule();
      return note;
    };
    expect(await noteWith([])).toEqual(['never with this bean']);
    expect(await noteWith([used])).toEqual([]);
    await opened('espresso');
  });

  it('is a line for what the last choice has changed, until the brew begins', async () => {
    const view = await opened('espresso');
    expect(cards()).not.toContain('changed');

    form.get(BrewEntryEditor).chooseBean('brazil');
    expect(cards()[0]).toBe('changed');
    expect(sentenceText(view.changed().text)).toBe('Bean brazil: 1 new value');

    form.session.start();
    expect(cards()).not.toContain('changed');
    expect(view.isLocked()).toBeTrue();
  });

  it('marks what a choice has brought along only once somebody was told of it', async () => {
    const view = await opened('espresso');
    const editor = form.get(BrewEntryEditor);
    const mill = () => [view.mill().name, view.mill().fresh];
    expect(mill()).toEqual(['niche', false]);

    editor.chooseMethod('v60');
    expect(mill()).toEqual(['comandante', false]);

    editor.choiceTold();
    expect(mill()).toEqual(['comandante', true]);
  });

  it('is no way to the fields of the method while the brew is under way', async () => {
    const view = await opened('espresso');
    expect(cards().at(-1)).toBe('adjust');

    for (const state of [
      { phase: 'starting' },
      { phase: 'waiting', for: 'scale' },
    ] as const) {
      form.session.state.set(state);
      expect(cards()).not.toContain('adjust');
    }
    form.session.start();
    expect(cards()).not.toContain('adjust');

    form.session.stop();
    expect(view.isOver()).toBeTrue();
    expect(cards().at(-1)).toBe('adjust');
  });

  it('is a box for each result that it had before the brew began, and none more', async () => {
    const view = await opened('v60');
    const result = () =>
      view
        .cards()
        .find(({ card }) => card === 'result')
        .views.map(({ key }) => key);
    const text = (key: string) =>
      view
        .cards()
        .flatMap(({ views }) => views)
        .find((field) => field.key === key)?.text;
    const before = result();
    expect(before).toContain('grams_per_liter');
    expect(text('grams_per_liter')).toBe('61,5');

    form.session.start();
    form.session.clock.set({ seconds: 95, milliseconds: 0 });
    form.session.measured.set({
      water: 100,
      firstDrip: { seconds: 30, milliseconds: 0 },
    });
    expect(result()).toEqual(before);
    // There is no result yet.
    expect(text('grams_per_liter')).toBe('');

    form.session.stop();
    expect(view.isOver()).toBeTrue();
    expect(text('grams_per_liter')).toBe('160');
    form.session.resume();
    expect(result()).toEqual(before);

    form.session.reset();
    form.get(BrewEntryEditor).type('grind_weight', '');
    expect(result()).not.toContain('grams_per_liter');
    form.session.start();
    form.get(BrewEntryEditor).type('grind_weight', '16');
    expect(result()).not.toContain('grams_per_liter');
  });

  it('is a grind size on the plate, or a card for one in words', async () => {
    const view = await opened('espresso');
    expect(view.grind()?.size.text).toBe('14');

    form.get(BrewEntryEditor).type('grind_size', 'like sea salt');

    expect(view.grind()).toBeUndefined();
    expect(cards()).toContain('grindInWords');
  });

  it('follows from the grind sizes used last with what the brew is made with', async () => {
    const brews = [15, 16.5].map((grind, at) =>
      brewAt(50 + at, {
        bean: 'kenya',
        method_of_preparation: 'espresso',
        mill: 'niche',
        grind_size: `${grind}`,
      }),
    );
    await opened('espresso', { brews: [...BREWS, ...brews] });
    const last = () => form.get(BrewFormFacts).lastGrinds();
    // The newest one is set.
    expect(last()).toEqual(['15', '14']);

    form.get(BrewEntryEditor).type('grind_size', '15');
    expect(last()).toEqual(['16.5', '14']);

    form.get(BrewEntryEditor).chooseMill('comandante');
    expect(last()).toEqual([]);
    form.get(BrewEntryEditor).chooseMethod('v60');
    expect(last()).toEqual(['26']);
  });

  it('is three boxes for the first brew of all', async () => {
    const view = await opened('v60', { brews: [] });

    expect(view.recipe().grind?.text).toBe('');
    expect(view.grind()).toBeUndefined();
    expect(cards()).toContain('recipe');
  });

  it('is the weight of the webhook as the target of an espresso, as set or for this brew alone', async () => {
    const view = await opened('espresso', {
      settings: settings(true, {
        brew_by_weight_webhook: {
          active: true,
          url: 'http://plug.local',
          defaultTargetWeight: 36,
        },
      } as object),
    });
    expect(view.recipe().target?.text).toBe('36');

    form.get(BrewEntryEditor).setTarget('40');
    expect(view.recipe().target?.text).toBe('40');
  });

  it('is that weight also where an older version has stored it as text', async () => {
    const view = await opened('espresso', {
      settings: settings(true, {
        brew_by_weight_webhook: {
          active: true,
          url: 'http://plug.local',
          defaultTargetWeight: '36,5',
        },
      } as object),
    });

    expect(view.recipe().target?.text).toBe('36,5');
  });

  it('is no grinder where the brew has no field for one', async () => {
    const { manage_parameters } = settings(true);
    const view = await opened('espresso', {
      settings: settings(true, {
        manage_parameters: {
          ...manage_parameters,
          mill: false,
          grind_weight: false,
        },
      }),
    });

    expect(view.mill()).toBeUndefined();
    expect(form.get(BrewFormChart).dose()).toBeUndefined();
  });

  it('is a place for each value that a device sends, and what is wrong with one', async () => {
    const view = await opened('espresso', {
      settings: settings(true, SCALE as object),
    });
    // It is set up, but not connected yet.
    expect(view.cells().map(({ name }) => name)).toEqual(['Lunar']);
    expect(view.warnings().length).toBe(1);
    expect(form.get(BrewFormDevices).canTare()).toBeTrue();
    expect(form.get(BrewFormBar).buttons().blocked).toEqual(['tare']);

    const devices = TestBed.inject(DeviceState);
    devices.setScale(new FakeScale('mine'));
    devices.setPressureDevice(new FakePressure());
    form.session.sources.set(
      sourcesWith({ scale: true, pressureSensor: true }),
    );

    expect(view.cells().map(({ value }) => value)).toEqual([
      'weight',
      'pressure',
    ]);
    expect(view.warnings()).toEqual([]);
    expect(form.get(BrewFormBar).buttons().blocked).toBeUndefined();
    devices.setScale(null);
    devices.setPressureDevice(null);
  });

  it('is the time of a mark on its key, once it was taken in this brew', async () => {
    await opened('v60');
    form.session.start();
    form.session.offers.update((offers) => new Set([...offers, 'bloom']));
    expect(form.get(BrewFormBar).buttons().times).toBeUndefined();

    form.session.clock.set({ seconds: 35, milliseconds: 0 });
    form.session.mark('bloom');
    form.session.offers.update(
      (offers) => new Set([...offers].filter((offer) => offer !== 'bloom')),
    );

    expect(form.get(BrewFormBar).buttons().times).toEqual({ bloom: '0:35' });
    expect(form.get(BrewFormBar).clock()).toBe('0:35');

    // Put right, it is another one there and in the curve.
    form.get(BrewEntryEditor).type('coffee_blooming_time', '40');
    expect(form.get(BrewFormBar).buttons().times).toEqual({ bloom: '0:40' });
    expect(
      form
        .get(BrewFormChart)
        .marks()
        .map(({ figure }) => figure),
    ).toEqual(['0:40']);
  });
});

describe('the machine of a brew in its form', () => {
  let form: OpenedForm<BrewNewPage>;

  beforeEach(() => runFramesAtOnce());

  afterEach(() => form.close());

  it('has a card that says where its curve comes from if it sends none, without any other device, until the clock runs', async () => {
    const machine = new StandInMachine();
    machine.answers(PreparationDeviceType.GAGGIMATE);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    form = new OpenedForm(BrewNewPage, {});
    await form.filled();
    expect(form.find('app-measuring-card').textContent).toContain(
      'The curve comes with the import',
    );

    form.session.start();
    await form.drawn();
    expect(form.all('app-measuring-card').length).toBe(0);
  });

  it('has its name in the bar, and one whose shots are imported offers that', async () => {
    const machine = new StandInMachine();
    machine.answers(PreparationDeviceType.GAGGIUINO);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    form = new OpenedForm(BrewNewPage, {});
    await form.drawn();

    expect(form.get(BrewFormDevices).facts().machine).toEqual({
      type: PreparationDeviceType.GAGGIUINO,
      name: 'Gaggiuino',
      connected: true,
    });
    expect(form.get(BrewFormBar).buttons().main).toBe('import');
  });

  it('leaves the form open with what was entered when it goes out of reach before the start', async () => {
    const type = PreparationDeviceType.MOVE2;
    const machine = new StandInMachine();
    machine.answers(type);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({
        methods: [espresso({ connectedPreparationDevice: { type } } as never)],
      }),
    );
    await form.filled();
    for (const [name, text] of [
      ['Dose', '18,5'],
      ['Stop at weight', '41'],
    ]) {
      const field = form.number(name);
      tapField(field, 0);
      typeKeys(text);
      field.blur();
      await form.drawn();
    }

    machine.goesOutOfReach();
    await form.drawn();

    expect(form.get(BrewFormDevices).facts().machine?.connected).toBeFalse();
    expect(form.closed).toBe(0);
    expect(form.questions.title).toBeUndefined();
    expect(form.number('Dose').value).toBe('18,5');
    expect(form.number('Stop at weight').value).toBe('41');
    const { grind_weight, preparationDeviceBrew } = form.brew.asBrew();
    expect(grind_weight).toBe(18.5);
    expect(preparationDeviceBrew).toEqual(
      jasmine.objectContaining({
        type,
        params: jasmine.objectContaining({ stopAtWeight: 41 }),
      }),
    );
  });

  it('has its program in the title of the live view, also one that is chosen while that is open', async () => {
    const { SANREMO_YOU } = PreparationDeviceType;
    const machine = new StandInMachine();
    machine.answers(SANREMO_YOU);
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    const method = { connectedPreparationDevice: { type: SANREMO_YOU } };
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({ methods: [espresso(method as object)], brews: [] }),
    );
    await form.filled();
    form.get(LiveLayer).open();
    await form.drawn();

    form.get(BrewEntryEditor).setParams({
      ...newParams(SANREMO_YOU),
      selectedMode: SanremoYOUMode.PROFILE_P2_CONTROLLING,
    });
    await form.drawn();

    expect(form.find('app-live-view h1').textContent).toBe('espresso · P2');
  });
});
