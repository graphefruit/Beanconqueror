import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  BREWS,
  espresso,
  kitchen,
  v60,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { until } from '../../../../test-utils/settings-section-harness';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { StandInMachine } from '../../../../test-utils/stand-in-machine';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewLeaving } from '../../brew-form/brew-leaving';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { MACHINE_OF_BREW } from '../../brew-form/form-machine';
import { open as openMachine } from '../machine';
import type { SheetAsked } from '../sheet-opener';
import { DrawnSheets } from './drawn-sheets';

const { METICULOUS, MOVE2, SANREMO_YOU } = PreparationDeviceType;
const {
  PROFILE_P1_CONTROLLING: P1,
  PROFILE_P3_CONTROLLING: P3,
  SLOT_CONTROLLING: PLACE,
} = SanremoYOUMode;
const YOUMOD = new Map([[1, 'Damian LRv3']]);

describe('the sheet of the machine in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let machine: StandInMachine;
  let sheets: DrawnSheets;
  let went: unknown[];

  beforeEach(() => {
    runFramesAtOnce();
    machine = new StandInMachine();
    sheets = new DrawnSheets();
    went = [];
    TestBed.overrideProvider(MACHINE_OF_BREW, { useValue: machine });
    TestBed.overrideProvider(ModalController, { useValue: sheets });
    TestBed.overrideProvider(NavController, {
      useValue: { navigateForward: (path: unknown) => went.push(path) },
    });
    TestBed.overrideProvider(Announcer, {
      useValue: { announce: () => undefined },
    });
    TestBed.overrideProvider(SanremoLibraryStore, {
      useValue: { builtinNames: signal(['Damian LRv3', 'PSPH']) },
    });
    TestBed.overrideProvider(SanremoProfileStore, {
      useValue: { slots: signal([]) },
    });
    TestBed.overrideProvider(SanremoMachines, {
      useValue: { use: () => undefined },
    });
  });
  afterEach(() => {
    sheets.clear();
    form.close();
  });

  /** A new espresso like the last one, which was made with `params` at such a machine. */
  async function brewAt(
    type: PreparationDeviceType,
    params: object = {},
  ): Promise<void> {
    const connected = { connectedPreparationDevice: { type } };
    machine.isLookedFor(type);
    form = new OpenedForm(
      BrewNewPage,
      { loadSpecificLastPreparation: { config: { uuid: 'espresso' } } },
      kitchen({
        methods: [espresso(connected as object), v60()],
        brews: [{ ...BREWS[2], preparationDeviceBrew: { type, params } }],
      }),
    );
    form.session.sources.set(sourcesWith({ scale: true }));
    await form.filled();
  }
  async function brewAtSanremo(
    params: Partial<ISanremoYOUParams> = {},
    names?: ReadonlyMap<number, string>,
  ): Promise<void> {
    await brewAt(SANREMO_YOU, {
      selectedMode: P1,
      stopAtWeight: 36,
      ...params,
    });
    machine.answers(SANREMO_YOU, names);
    await form.drawn();
  }
  /** Until what has changed is drawn. */
  async function settled(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await form.drawn();
    }
  }
  /** Until so many sheets lie over the form: what one is loaded from takes real time. */
  async function areOpen(count: number): Promise<void> {
    await until(() => sheets.open.length === count);
    await settled();
  }
  async function open(asked: Partial<SheetAsked> = {}): Promise<void> {
    let isOver = false;
    runInInjectionContext(form.get(Injector as never), async () => {
      await openMachine({ leadTo: () => undefined, ...asked });
      isOver = true;
    });
    await until(() => isOver || sheets.open.length === 1);
    await settled();
  }
  async function tap(words: string): Promise<void> {
    sheets.top.tap(words);
    await settled();
  }
  const chosen = () =>
    form.brew.entry().machine?.params as ISanremoYOUParams | undefined;
  const row = () => form.find('#brew-machine').ariaLabel;

  it('opens with a tap on its row, titled with the machine', async () => {
    await brewAtSanremo();
    form.find('#brew-machine').click();
    await areOpen(1);

    expect(sheets.top.find('h1').textContent).toBe('Sanremo YOU');
  });

  it('changes the brew at once, as is to be seen behind it', async () => {
    await brewAtSanremo();
    await open();
    expect(row()).toBe('Sanremo YOU, Control, P1, The app stops at 36 g, on');

    await tap('P3');

    expect(chosen()?.selectedMode).toBe(P3);
    expect(row()).toContain('Control, P3');
    expect(
      sheets.top
        .all('app-segment [aria-checked="true"]')
        .map(({ textContent }) => textContent?.trim()),
    ).toEqual(['P3']);
  });

  it('is one of those of the form: light, without a grip, and above the bar of a brew that runs', async () => {
    await brewAtSanremo();
    await open({ above: document.createElement('footer') });

    const { cssClass, handle } = sheets.top.options;
    expect(cssClass).toContain('bq-sheet');
    expect(cssClass).toContain('bq-sheet--above');
    expect(handle).toBeFalse();
  });

  it('leaves the field of a weight that is still being typed as somebody swipes it away', async () => {
    await brewAtSanremo();
    await open();
    const field = sheets.top.find<HTMLInputElement>('app-stepper input');
    field.focus();
    expect(document.activeElement).toBe(field);

    void sheets.top.close();

    // While it still stands there, so the browser tells what was typed.
    expect(field.isConnected).toBeTrue();
    expect(document.activeElement).not.toBe(field);
    field.value = '38';
    field.dispatchEvent(new Event('change'));
    expect(chosen()?.stopAtWeight).toBe(38);
    expect(form.brew.entry().stopFrom).toBe('own');
  });

  for (const [when, goes] of Object.entries({
    'the brew begins': () => form.session.start(),
    'the machine is lost': () => machine.goesOutOfReach(),
  })) {
    it(`leaves the field of a weight that is being typed before ${when}`, async () => {
      await brewAtSanremo();
      await open();
      const field = sheets.top.find<HTMLInputElement>('app-stepper input');
      field.focus();
      let wasLeftInPlace = false;
      field.addEventListener(
        'blur',
        () => (wasLeftInPlace = field.isConnected),
      );

      goes();
      await settled();

      expect(wasLeftInPlace).toBeTrue();
    });
  }

  it('begins with the weight of a new brew where the stop is switched on again', async () => {
    await brewAtSanremo();
    await open();
    const { stopFrom } = form.brew.entry();
    const turn = async (checked: boolean) => {
      sheets.top
        .find('ion-toggle')
        .dispatchEvent(new CustomEvent('ionChange', { detail: { checked } }));
      await settled();
    };

    await turn(false);
    expect(chosen()?.stopAtWeight).toBe(0);
    expect(row()).toContain('The program runs to its end');

    await turn(true);
    expect(chosen()?.stopAtWeight).toBe(36);
    expect(form.brew.entry().stopFrom).toBe(stopFrom);
  });

  it('only says what is chosen while the machine is away, and lets it be chosen once that is back', async () => {
    await brewAtSanremo();
    machine.goesOutOfReach();
    await open();
    expect(sheets.top.find('.away').textContent).toContain('Not reachable.');
    expect(sheets.top.all('dd').map(({ textContent }) => textContent)).toEqual(
      ['Control', 'P1', '36 g'].map((value) => jasmine.stringContaining(value)),
    );

    machine.answers(SANREMO_YOU);
    await settled();
    expect(sheets.top.all('.away, dd')).toEqual([]);
    expect(sheets.top.all('app-segment').length).toBe(1);
  });

  it('only says what is chosen once the brew has begun', async () => {
    await brewAtSanremo();
    form.session.start();
    await open();

    expect(sheets.top.all('app-segment, .away')).toEqual([]);
    expect(sheets.top.all('dt').length).toBe(3);
  });

  it('has the places of the machine in a sheet of its own over it', async () => {
    await brewAtSanremo({}, YOUMOD);
    await open();
    await tap('Place');

    expect(sheets.open.length).toBe(2);
    const { cssClass } = sheets.top.options;
    expect(cssClass).toContain('bq-sheet');
    expect(sheets.top.find('h1').textContent).toBe('Choose a place');
    expect(sheets.top.all('ion-radio').length).toBe(16);

    await sheets.top.close(14, 'choose');
    await settled();
    expect(chosen()).toEqual(
      jasmine.objectContaining({ selectedMode: PLACE, slot: 14 }),
    );
    expect(sheets.open.length).toBe(1);
  });

  it('chooses no place where that sheet was swiped away', async () => {
    await brewAtSanremo({}, YOUMOD);
    await open();
    await tap('Place');
    await sheets.top.close();
    await settled();

    expect(chosen()?.selectedMode).toBe(P1);
  });

  it('closes the places with the machine they are of, so none is chosen that is lost', async () => {
    await brewAtSanremo({}, YOUMOD);
    await open();
    await tap('Place');

    machine.goesOutOfReach();
    await settled();
    expect(sheets.open.length).toBe(1);
    expect(sheets.top.find('.away').textContent).toContain('Not reachable.');
    expect(chosen()?.selectedMode).toBe(P1);

    machine.answers(SANREMO_YOU, YOUMOD);
    await settled();
    await tap('Place');
    await sheets.top.close(14, 'choose');
    await settled();
    expect(chosen()?.slot).toBe(14);
  });

  for (const [words, at] of [
    ['Place', 'places'],
    ['Temperatures and steam', 'temperatures'],
  ]) {
    it(`offers its ${at} no more once the brew begins`, async () => {
      await brewAtSanremo({}, YOUMOD);
      await open();
      await tap(words);
      await areOpen(2);

      form.session.start();
      await settled();

      expect(sheets.open.length).toBe(1);
      expect(sheets.top.find('h1').textContent).toBe('Sanremo YOU');
    });
  }

  it('says as its row does that a shot is stopped by hand where the machine is lost in it', async () => {
    await brewAtSanremo();
    form.session.start();
    machine.goesOutOfReach();
    await form.drawn();
    await open();

    expect(row()).toContain('Start and stop by hand');
    expect(sheets.top.find('.away').textContent.trim()).toBe(
      'Not reachable. Start and stop by hand',
    );
  });

  it('leads to the profiles of the machine as soon as the form is left for them', async () => {
    await brewAtSanremo({}, YOUMOD);
    const leaving = spyOn(form.get(BrewLeaving), 'leaveFor').and.callThrough();
    await open();
    await tap('View and edit profiles');

    expect(sheets.open).toEqual([]);
    expect(leaving).toHaveBeenCalledTimes(1);
    expect(form.closed).toBe(1);
    expect(went).toEqual([
      ['/home/profile/preparations', 'espresso', 'sanremo', 'profiles'],
    ]);
  });

  it('stays where the form is not left after all', async () => {
    await brewAtSanremo({}, YOUMOD);
    spyOn(form.get(BrewLeaving), 'leaveFor').and.resolveTo(false);
    await open();
    await tap('View and edit profiles');

    expect(went).toEqual([]);
    expect(form.closed).toBe(0);
  });

  it('leads to the temperatures of the machine without leaving the brew', async () => {
    await brewAtSanremo();
    await open();
    await tap('Temperatures and steam');
    await areOpen(2);

    expect(sheets.top.options.componentProps).toEqual({
      method: 'espresso',
      mayWrite: jasmine.any(Function),
    });
    expect(form.closed).toBe(0);
  });

  it('does not open for a machine that nothing can be chosen at yet and nothing said of', async () => {
    await brewAt(METICULOUS);
    machine.answers(METICULOUS);
    await open();

    expect(sheets.open).toEqual([]);
  });

  it('says what to look at while a machine without a sheet of its own is away', async () => {
    await brewAt(MOVE2);
    machine.answers(MOVE2);
    machine.goesOutOfReach();
    await open();

    expect(sheets.top.find('.away').textContent).toContain('Bluetooth');
  });

  it('closes once such a machine is back, as there is nothing left to say of it', async () => {
    await brewAt(MOVE2);
    machine.answers(MOVE2);
    machine.goesOutOfReach();
    await open();
    expect(sheets.open.length).toBe(1);

    machine.answers(MOVE2);
    await settled();
    expect(sheets.open).toEqual([]);
  });
});
