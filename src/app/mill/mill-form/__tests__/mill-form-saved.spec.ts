import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { IGrindScale, IMill } from '../../../../interfaces/mill/iMill';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { MillDraft } from '../../../../stores/mills/mill-form-rules';
import { MillFormComponent } from '../mill-form.component';

const MILL = {
  name: 'C40',
  note: 'Brush it',
  finished: false,
  attachments: [],
  has_adjustable_speed: false,
  has_timer: false,
  config: { uuid: 'c40', unix_timestamp: 1 },
} as IMill;

const CLICKS: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 40,
  rc: false,
};

/** What "Save" stores of what was tapped in the form as it is drawn. */
describe('The form of a grinder, tapped and saved', () => {
  let fixture: ComponentFixture<MillFormComponent>;
  let add: jasmine.Spy;
  let edit: jasmine.Spy;
  let brews: unknown[];

  const element = () => fixture.nativeElement as HTMLElement;
  const form = () =>
    fixture.componentInstance as unknown as {
      draft: { update(change: (draft: MillDraft) => MillDraft): void };
      save(): Promise<void>;
    };

  async function show(mill?: IMill): Promise<void> {
    fixture = TestBed.createComponent(MillFormComponent);
    fixture.componentRef.setInput('mill', mill);
    document.body.append(element());
    await fixture.whenStable();
  }

  async function tap(name: string): Promise<void> {
    const control = [
      ...element().querySelectorAll<HTMLElement>('button, ion-button'),
    ].find((one) =>
      [one.getAttribute('aria-label'), one.textContent?.trim()].some((said) =>
        said?.startsWith(name),
      ),
    );
    if (!control) {
      throw new Error(`There is no "${name}"`);
    }
    control.click();
    await fixture.whenStable();
  }

  async function switchOn(name: string): Promise<void> {
    const toggle = [
      ...element().querySelectorAll<HTMLIonToggleElement>('ion-toggle'),
    ].find((one) => one.textContent?.trim() === name);
    if (!toggle) {
      throw new Error(`There is no switch "${name}"`);
    }
    toggle.checked = true;
    toggle.dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    await fixture.whenStable();
  }

  beforeEach(() => {
    add = jasmine.createSpy('add').and.resolveTo({ saved: true });
    edit = jasmine.createSpy('edit').and.resolveTo({ saved: true });
    brews = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        { provide: HapticService, useValue: { tick: () => Promise.resolve() } },
        {
          provide: BrewUsageStore,
          useValue: { storedBrewsOf: () => brews },
        },
        { provide: MillCommands, useValue: { add, edit } },
        {
          provide: UIImage,
          useValue: {
            deleteAddedPhotos: () => Promise.resolve(),
            deleteRemovedPhotos: () => Promise.resolve(),
          },
        },
        {
          provide: UIToast,
          useValue: { showInfoToast: () => Promise.resolve() },
        },
        { provide: UIAlert, useValue: {} },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: () => undefined,
            trackContentImpression: () => undefined,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });
  afterEach(() => element().remove());

  const scales: readonly {
    kind: string;
    taps: readonly string[];
    scale: IGrindScale | undefined;
  }[] = [
    {
      kind: 'Number',
      taps: ['0.5', 'Coarsest 50, increase'],
      scale: { kind: 'number', step: 0.5, min: 0, max: 50.5 },
    },
    {
      kind: 'Clicks',
      taps: ['Finest 0, increase', 'Coarsest 40, increase'],
      scale: { ...CLICKS, min: 1, max: 41 },
    },
    {
      kind: 'Turns',
      taps: [
        'Turns 3, increase',
        'Numbers per turn 10, decrease',
        'Ticks per number 10, increase',
      ],
      scale: { kind: 'turns', turns: 4, numbers: 9, ticks: 11 },
    },
    {
      kind: 'µm',
      taps: ['25', 'Finest 0, increase'],
      scale: { kind: 'micron', step: 25, min: 25, max: 1000 },
    },
    { kind: 'Free text', taps: [], scale: undefined },
  ];
  for (const { kind, taps, scale } of scales) {
    it(`stores the scale of the kind "${kind}"`, async () => {
      await show();
      form().draft.update((draft) => ({ ...draft, name: ' My grinder ' }));
      await tap(kind);
      for (const name of taps) {
        await tap(name);
      }
      await form().save();

      const [stored] = add.calls.mostRecent().args as [Partial<IMill>];
      expect(stored).toEqual({
        name: 'My grinder',
        note: '',
        ...(scale ? { grind_scale: scale } : {}),
        has_adjustable_speed: false,
        has_timer: false,
        attachments: [],
      });
    });
  }

  it('stores speed and timer of a grinder that had neither', async () => {
    await show(MILL);
    await switchOn('Adjustable speed');
    await tap('Speed from 300 revolutions per minute, increase');
    await switchOn('Grind timer');
    await form().save();

    expect(edit).toHaveBeenCalledOnceWith('c40', {
      has_adjustable_speed: true,
      speed_range: { min: 350, max: 1500, step: 50 },
      has_timer: true,
    });
  });

  it('stores burrs that were added, and of those so far only what they are called', async () => {
    brews = [{ mill: 'c40', config: { uuid: 'b', unix_timestamp: 5 } }];
    await show(MILL);
    await tap('More fields');
    await tap('Add burrs');
    form().draft.update((draft) => ({
      ...draft,
      burrs: draft.burrs.map((burr, index) =>
        index === 1 ? { ...burr, name: 'SSP ' } : burr,
      ),
    }));
    await form().save();

    const [, { burrs, ...others }] = edit.calls.mostRecent().args as [
      string,
      Partial<IMill>,
    ];
    expect(others).toEqual({});
    expect(
      burrs?.map(({ name, archived, config }) => ({
        name,
        archived,
        ofGrinder: config.uuid === 'c40',
      })),
    ).toEqual([
      { name: 'Original', archived: false, ofGrinder: true },
      { name: 'SSP', archived: false, ofGrinder: false },
    ]);
  });
});
