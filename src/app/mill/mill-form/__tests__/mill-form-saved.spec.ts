import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { IGrindScale, IMill } from '../../../../interfaces/mill/iMill';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { installedBurr } from '../../../../stores/mills/burr-rules';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { MillDraft } from '../../../../stores/mills/mill-form-rules';
import { MillFormComponent, MillFormFocus } from '../mill-form.component';

const MILL = {
  name: 'C40',
  note: 'Brush it',
  finished: false,
  attachments: [],
  has_adjustable_speed: false,
  has_timer: false,
  config: { uuid: 'c40', unix_timestamp: 1 },
} as IMill;

const BURR = {
  name: 'SSP',
  archived: false,
  config: { uuid: 'c40', unix_timestamp: 1 },
};

const PHOTO = 'first.jpg';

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
  let create: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const form = () =>
    fixture.componentInstance as unknown as {
      draft: { update(change: (draft: MillDraft) => MillDraft): void };
      save(): Promise<void>;
      confirmLeave(): Promise<boolean>;
    };

  async function show(mill?: IMill, focus?: MillFormFocus): Promise<void> {
    fixture = TestBed.createComponent(MillFormComponent);
    fixture.componentRef.setInput('mill', mill);
    fixture.componentRef.setInput('focus', focus);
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
    create = jasmine.createSpy('create');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { create } },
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

  it('stores that the bean feed can be set, and leaves an old grinder without it alone', async () => {
    await show(MILL);
    await form().save();
    expect(edit).toHaveBeenCalledOnceWith('c40', {});

    await switchOn('Adjustable bean feed');
    await form().save();
    expect(edit.calls.mostRecent().args).toEqual([
      'c40',
      { has_adjustable_feed: true },
    ]);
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

  it('leaves the installed burrs in where new ones are only added', async () => {
    await show(MILL);
    await tap('More fields');
    await tap('Add burrs');
    form().draft.update((draft) => ({
      ...draft,
      burrs: draft.burrs.map((burr) => ({ ...burr, name: burr.name || 'SSP' })),
    }));
    await form().save();

    const [, { burrs }] = edit.calls.mostRecent().args as [
      string,
      Partial<IMill>,
    ];
    expect(installedBurr({ ...MILL, burrs })?.config.uuid).toBe('c40');
  });

  it('takes a try in the preview for no change', async () => {
    await show({ ...MILL, grind_scale: CLICKS });
    await tap('Coarser, to 21 clicks');
    expect(element().querySelector('.preview .value')?.textContent).toContain(
      '21',
    );

    expect(await form().confirmLeave()).toBeTrue();
    expect(create).not.toHaveBeenCalled();
    await form().save();
    expect(edit).toHaveBeenCalledOnceWith('c40', {});
  });

  it('puts the focus on the kind of the scale where "Scale changed" is cancelled', async () => {
    brews = [
      {
        mill: 'c40',
        grind_size: '24',
        config: { uuid: 'b', unix_timestamp: 5 },
      },
    ];
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve({ role: 'cancel' }),
    });
    await show({ ...MILL, grind_scale: CLICKS });
    await tap('Coarsest 40, increase');
    await form().save();

    expect(edit).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent?.trim()).toBe('Clicks');
    expect(document.activeElement?.getAttribute('role')).toBe('radio');
  });

  it('follows name, model and photo in its head', async () => {
    await show();
    const head = () =>
      element()
        .querySelector('app-detail-head')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
    const quiet = () =>
      element().querySelector('app-detail-head')?.classList.contains('quiet');
    const icon = () =>
      element()
        .querySelector('app-detail-head app-thumb ion-icon')
        ?.getAttribute('name');
    expect(head()).toBe('Other grinder');
    expect(quiet()).toBeTrue();
    expect(icon()).toBe('beanconqueror-mill');

    form().draft.update((draft) => ({
      ...draft,
      name: 'Office',
      model: 'niche-zero',
    }));
    await fixture.whenStable();
    expect(head()).toContain('Office');
    expect(head()).toContain('Niche Zero');
    expect(head()).toContain('Electric grinder');
    expect(quiet()).toBeFalse();
    expect(icon()).toBe('beanconqueror-mill-electric');

    const photos = fixture.debugElement.query(By.directive(PhotoAddComponent))
      .componentInstance as PhotoAddComponent;
    const picture = () =>
      (
        fixture.debugElement.query(By.css('app-detail-head app-thumb'))
          .componentInstance as ThumbComponent
      ).photo();
    photos.changed.emit([PHOTO, 'second.jpg']);
    await fixture.whenStable();
    expect(picture()).toBe(PHOTO);

    photos.changed.emit([]);
    await fixture.whenStable();
    expect(picture()).toBeUndefined();
    expect(icon()).toBe('beanconqueror-mill-electric');
  });

  for (const [focus, id] of [
    ['speed', 'mill-form-speed'],
    ['feed', 'mill-form-feed'],
    ['burr:c40', 'mill-burr-c40'],
  ] as const) {
    it(`puts the focus on ${id} where the detail leads there`, async () => {
      await show({ ...MILL, burrs: [BURR] }, focus);
      // It waits until the control is drawn.
      for (let frame = 0; frame < 60; frame++) {
        if (document.activeElement?.id === id) {
          break;
        }
        await new Promise((next) => requestAnimationFrame(next));
      }
      expect(document.activeElement?.id).toBe(id);
    });
  }
});
