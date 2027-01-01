import { CUSTOM_ELEMENTS_SCHEMA, EventEmitter, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BluetoothScale } from '../../../../classes/devices/bluetoothDevice';
import { Vessel } from '../../../../classes/vessel/vessel';
import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { DeviceState } from '../../../../stores/devices/device-state';
import { VesselCommands } from '../../../../stores/vessels/vessel-commands';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { advance, withMockClock } from '../../../../test-utils/fake-clock';
import { VesselFormComponent } from '../vessel-form.component';

function carafe(weight = 238): DeepReadonly<IVessel> {
  const vessel = Object.assign(new Vessel(), { name: 'Carafe', weight });
  vessel.config.uuid = 'v1';
  return JSON.parse(JSON.stringify(vessel)) as IVessel;
}

/** What the tests reach of the form beyond its template. */
interface FormView {
  draft: {
    (): { name: string; weight: string };
    set(draft: { name: string; weight: string }): void;
  };
  title(): string;
  applies(): string;
  scaleShown(): boolean;
  weighable(): boolean;
  scaleText(): string;
  weigh(): void;
  save(): Promise<void>;
  pick(uuid: string): Promise<void>;
}

/** A connected scale as the form reads it. */
interface FakeScale {
  weight: number;
  getWeight(): number;
  weightChange: EventEmitter<{ actual: number }>;
}

describe('VesselFormComponent', () => {
  let fixture: ComponentFixture<VesselFormComponent>;
  let commands: jasmine.SpyObj<VesselCommands>;
  let report: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let closed: jasmine.Spy;
  const usage = signal(new Map<string, object>());
  const vessels = signal<DeepReadonly<IVessel>[]>([]);
  let announce: jasmine.Spy;
  let modalDismiss: jasmine.Spy | undefined;

  const form = () => fixture.componentInstance as unknown as FormView;
  const element = () => fixture.nativeElement as HTMLElement;

  const weight = () =>
    element().querySelector<HTMLInputElement>('#vessel-form-weight input');
  const scaleKey = () =>
    element().querySelector<HTMLButtonElement>('#vessel-form-weight .scale');
  const scaleLine = () =>
    element().querySelector('#vessel-form-scale')?.textContent;

  function show(vessel?: DeepReadonly<IVessel>): void {
    fixture = TestBed.createComponent(VesselFormComponent);
    fixture.componentRef.setInput('vessel', vessel);
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
  }

  function connectScale(weight: number): FakeScale {
    const connected: FakeScale = {
      weight,
      getWeight: () => connected.weight,
      weightChange: new EventEmitter(),
    };
    TestBed.inject(DeviceState).setScale(
      connected as unknown as BluetoothScale,
    );
    return connected;
  }

  beforeEach(() => {
    usage.set(new Map());
    vessels.set([]);
    modalDismiss = undefined;
    announce = jasmine.createSpy('announce');
    commands = jasmine.createSpyObj<VesselCommands>('VesselCommands', [
      'add',
      'edit',
    ]);
    commands.add.and.resolveTo('new');
    commands.edit.and.resolveTo(true);
    report = jasmine.createSpy('report').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: VesselCommands, useValue: commands },
        { provide: BrewUsageStore, useValue: { byVessel: usage } },
        { provide: VesselStore, useValue: { entries: vessels } },
        { provide: RequiredFields, useValue: { report } },
        { provide: UIToast, useValue: { showInfoToast } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: ModalController, useValue: {} },
        { provide: Announcer, useValue: { announce } },
        {
          provide: IonModalToken,
          useFactory: () =>
            modalDismiss
              ? { dismiss: modalDismiss, addEventListener: () => undefined }
              : null,
        },
      ],
    });
    TestBed.overrideComponent(VesselFormComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    // The minute timer of the app clock runs as long as the app; started
    // before a fake clock, it is not a timer the test leaves behind.
    TestBed.inject(AppClock);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      VESSEL: {
        APPLIES_ONE: 'Applies to the 1 brew with this vessel.',
        APPLIES_OTHER: 'Applies to all {{count}} brews with this vessel.',
        SCALE_NOW: 'Scale: {{value}}',
        DUPLICATE: 'Already in the list: {{vessel}}',
        PICK: 'Choose this one',
        PICK_SCREEN_READER: 'Choose this one, vessel {{vesselName}}',
        UNNAMED: 'Vessel without a name',
        WEIGH_ZERO: 'Scale shows 0 g – put the vessel on',
        WEIGHT_INVALID: 'Weight in grams, e.g. 238 or 238.5',
        WEIGHED: '{{value}} taken as the empty weight',
      },
      SETTINGS_STEPPER: { UNIT_GRAMS: 'grams' },
      PREPARATION_LIST_BREWS_OTHER: '{{count}} brews',
    });
    translate.use('en');
  });

  it('adds a vessel with its empty weight, a decimal comma as a point', async () => {
    show();
    expect(form().title()).toBe('VESSEL.ADD');
    expect(form().applies()).toBe('');
    form().draft.set({ name: '  Glass ', weight: '182,5' });

    await form().save();

    expect(commands.add.calls.allArgs()).toEqual([
      [{ name: 'Glass', weight: 182.5 }],
    ]);
    expect(showInfoToast).toHaveBeenCalledOnceWith('VESSEL.TOAST_ADDED');
    expect(closed).toHaveBeenCalledOnceWith(true);
  });

  it('says that a change applies to every brew with the vessel and saves it', async () => {
    usage.set(new Map([['v1', { brews: 312 }]]));
    show(carafe());
    fixture.detectChanges();

    expect(form().title()).toBe('VESSEL.FORM_EDIT');
    expect(form().draft()).toEqual({ name: 'Carafe', weight: '238' });
    expect(element().querySelector('.applies')?.textContent).toBe(
      'Applies to all 312 brews with this vessel.',
    );
    form().draft.set({ name: 'Carafe', weight: '240' });

    await form().save();

    expect(commands.edit.calls.allArgs()).toEqual([
      ['v1', { name: 'Carafe', weight: 240 }],
    ]);
    expect(showInfoToast).toHaveBeenCalledOnceWith('VESSEL.TOAST_EDITED');
  });

  it('names the one brew, and starts without a weight of 0', () => {
    usage.set(new Map([['v1', { brews: 1 }]]));
    show(carafe(0));

    expect(form().applies()).toBe('Applies to the 1 brew with this vessel.');
    expect(form().draft().weight).toBe('');
  });

  it('saves nothing without a name and says so', async () => {
    show();
    form().draft.set({ name: '   ', weight: '100' });

    await form().save();

    expect(report).toHaveBeenCalledTimes(1);
    expect(commands.add.calls.count()).toBe(0);
    expect(closed).not.toHaveBeenCalled();
  });

  for (const typed of ['1.020', '1,020', 'abc', '238,46']) {
    it(`saves nothing for the weight "${typed}" and says so at the field`, async () => {
      show(carafe());
      form().draft.set({ name: 'Carafe', weight: typed });
      fixture.detectChanges();

      const focused = spyOn(weight(), 'focus');

      await form().save();
      fixture.detectChanges();

      expect(commands.edit.calls.count()).toBe(0);
      expect(closed).not.toHaveBeenCalled();
      expect(
        element()
          .querySelector('#vessel-form-weight .wrong')
          ?.textContent?.trim(),
      ).toBe('Weight in grams, e.g. 238 or 238.5');
      expect(weight().getAttribute('aria-invalid')).toBe('true');
      expect(weight().value).toBe(typed);
      expect(focused).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledOnceWith(
        'Weight in grams, e.g. 238 or 238.5',
      );
    });
  }

  it('keeps a weight with more decimals from old brews while it is not retyped', async () => {
    show(carafe(238.46));
    form().draft.set({ name: 'Hario jug', weight: '238.46' });

    await form().save();

    expect(commands.edit.calls.allArgs()).toEqual([
      ['v1', { name: 'Hario jug', weight: 238.46 }],
    ]);
  });

  it('saves no weight for an empty field', async () => {
    show(carafe());
    form().draft.set({ name: 'Carafe', weight: ' ' });

    await form().save();

    expect(commands.edit.calls.allArgs()).toEqual([
      ['v1', { name: 'Carafe', weight: 0 }],
    ]);
  });

  it('names a current vessel of the name typed, which can be chosen instead', async () => {
    const jug = { ...carafe(), name: 'Hario jug' } as DeepReadonly<IVessel>;
    const other = JSON.parse(JSON.stringify(jug)) as IVessel;
    other.config.uuid = 'v2';
    vessels.set([jug, { ...other, name: 'Glass', finished: true }]);
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    show();
    const picked = jasmine.createSpy('picked');
    fixture.componentInstance.picked.subscribe(picked);
    expect(element().querySelector('.duplicate p')).toBeNull();

    form().draft.set({ name: 'hario jug ', weight: '' });
    fixture.detectChanges();

    expect(element().querySelector('.duplicate p')?.textContent).toBe(
      'Already in the list: Hario jug\u00a0· 238\u00a0g',
    );
    expect(
      element().querySelector('.duplicate button')?.getAttribute('aria-label'),
    ).toBe('Choose this one, vessel Hario jug');
    // An archived one is not offered; saving a second one stays possible.
    form().draft.set({ name: 'Glass', weight: '' });
    fixture.detectChanges();
    expect(element().querySelector('.duplicate p')).toBeNull();

    form().draft.set({ name: 'Hario jug', weight: '' });
    fixture.detectChanges();
    element().querySelector<HTMLElement>('.duplicate button').click();
    await fixture.whenStable();

    expect(picked).toHaveBeenCalledOnceWith('v1');
    expect(modalDismiss).toHaveBeenCalledOnceWith('v1', 'picked');
    expect(commands.add.calls.count()).toBe(0);
  });

  it('does not name the vessel being edited as already in the list', () => {
    vessels.set([carafe()]);
    show(carafe());

    expect(element().querySelector('.duplicate p')).toBeNull();
  });

  it('stays open when the vessel could not be saved', async () => {
    commands.add.and.resolveTo(undefined);
    show();
    form().draft.set({ name: 'Glass', weight: '' });

    await form().save();

    expect(closed).not.toHaveBeenCalled();
  });

  it('adds the vessel once when Save is tapped twice, and holds Save meanwhile', async () => {
    let added!: (uuid: string) => void;
    commands.add.and.returnValue(
      new Promise<string | undefined>((resolve) => (added = resolve)),
    );
    show();
    form().draft.set({ name: 'Glass', weight: '' });
    const button = () => element().querySelector('app-head-save button');

    const first = form().save();
    const second = form().save();
    await second;
    fixture.detectChanges();

    expect(commands.add.calls.count()).toBe(1);
    expect(button().getAttribute('aria-disabled')).toBe('true');

    added('new');
    await first;
    fixture.detectChanges();
    expect(closed).toHaveBeenCalledOnceWith(true);
    expect(button().getAttribute('aria-disabled')).toBeNull();
  });

  it('offers no weighing without a connected scale', () => {
    show();

    expect(form().scaleShown()).toBeFalse();
    expect(scaleKey()).toBeNull();
    expect(scaleLine()).toBeUndefined();
  });

  it(
    'takes the live weight of the scale as the empty weight',
    withMockClock(async () => {
      const connected = connectScale(0);
      show();
      expect(form().scaleShown()).toBeTrue();
      expect(form().weighable()).toBeFalse();
      // Held, and its line says why.
      expect(scaleLine()).toBe('Scale shows 0 g – put the vessel on');
      expect(scaleKey().getAttribute('aria-disabled')).toBe('true');
      expect(scaleKey().getAttribute('aria-describedby')).toBe(
        'vessel-form-scale',
      );
      scaleKey().click();
      expect(form().draft().weight).toBe('');

      connected.weightChange.emit({ actual: 412.1 });
      connected.weightChange.emit({ actual: 412.44 });
      await advance(200);
      fixture.detectChanges();

      expect(form().weighable()).toBeTrue();
      expect(form().scaleText()).toBe('Scale: 412.4\u00a0g');
      expect(scaleLine()).toBe('Scale: 412.4\u00a0g');
      expect(scaleKey().getAttribute('aria-disabled')).toBeNull();
      scaleKey().click();
      expect(form().draft().weight).toBe('412.4');
      expect(announce).toHaveBeenCalledOnceWith(
        '412.4 grams taken as the empty weight',
      );
      await advance();
    }),
  );

  it('follows a scale that connects and goes away while it is open', () => {
    show();
    expect(form().scaleShown()).toBeFalse();

    connectScale(238);
    fixture.detectChanges();
    expect(form().scaleShown()).toBeTrue();
    expect(form().weighable()).toBeTrue();

    TestBed.inject(DeviceState).setScale(null);
    fixture.detectChanges();
    expect(form().scaleShown()).toBeFalse();
    expect(form().weighable()).toBeFalse();
    form().weigh();
    expect(form().draft().weight).toBe('');
  });

  it('keeps what was typed when the scale goes away', () => {
    connectScale(238);
    show();
    form().draft.set({ name: 'Glass', weight: '182,5' });
    fixture.detectChanges();
    expect(scaleKey()).not.toBeNull();

    TestBed.inject(DeviceState).setScale(null);
    fixture.detectChanges();

    expect(scaleKey()).toBeNull();
    expect(scaleLine()).toBeUndefined();
    expect(weight().value).toBe('182,5');
    expect(form().draft()).toEqual({ name: 'Glass', weight: '182,5' });
  });

  it('takes nothing from a scale below 0 and says what it shows', () => {
    connectScale(-3.2);
    show();
    expect(scaleLine()).toBe('Scale: -3.2\u00a0g');
    scaleKey().click();
    expect(form().draft().weight).toBe('');
  });

  it('writes the weight as the language does, and stores it unchanged', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {});
    translate.use('de');
    show(carafe(238.46));
    expect(form().draft().weight).toBe('238,46');

    await form().save();

    expect(commands.edit.calls.allArgs()).toEqual([
      ['v1', { name: 'Carafe', weight: 238.46 }],
    ]);
  });

  describe('its head', () => {
    const head = () => element().querySelector('app-detail-head');
    const headText = (selector: string) =>
      head().querySelector(selector)?.textContent?.trim();

    it('follows the name of the vessel being edited, over its brews', () => {
      usage.set(new Map([['v1', { brews: 312 }]]));
      show(carafe());
      expect(headText('h2')).toBe('Carafe');
      expect(headText('p.lines')).toBe('312 brews');

      form().draft.set({ name: 'Hario jug', weight: '' });
      fixture.detectChanges();
      expect(headText('h2')).toBe('Hario jug');
    });

    it('says of a vessel without a name that it has none', () => {
      show({ ...carafe(), name: '' });
      expect(headText('h2')).toBe('Vessel without a name');
      expect(head().classList).toContain('quiet');
    });

    it('is not there for a new vessel', () => {
      show();
      expect(head()).toBeNull();
    });
  });

  it('starts with the weight the scale shows', () => {
    connectScale(238.04);
    show();

    expect(form().weighable()).toBeTrue();
    expect(form().scaleText()).toBe('Scale: 238\u00a0g');
  });

  it('closes its modal with the uuid of the saved vessel', async () => {
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    show();
    form().draft.set({ name: 'Glass', weight: '' });

    await form().save();

    expect(modalDismiss).toHaveBeenCalledOnceWith('new', 'saved');
  });

  it('closes its modal with the uuid of the edited vessel', async () => {
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    show(carafe());

    await form().save();

    expect(modalDismiss).toHaveBeenCalledOnceWith('v1', 'saved');
  });

  it('resolves the uuid of the vessel saved or chosen in the modal', async () => {
    let result = { data: 'new' as string | undefined, role: 'saved' };
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve(result),
    };
    const controller = {
      create: jasmine.createSpy('create').and.resolveTo(modal),
    } as unknown as ModalController;

    expect(await VesselFormComponent.open(controller, {})).toEqual({
      uuid: 'new',
      picked: false,
    });
    result = { data: 'v1', role: 'picked' };
    expect(await VesselFormComponent.open(controller, {})).toEqual({
      uuid: 'v1',
      picked: true,
    });
    result = { data: undefined, role: 'closed' };
    expect(await VesselFormComponent.open(controller, {})).toBeUndefined();
  });
});
