import { NgClass, NgTemplateOutlet } from '@angular/common';
import {
  NO_ERRORS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { BREW_QUANTITY_TYPES_ENUM } from '../../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { BeanFunction } from '../../../pipes/bean/beanFunction';
import { BrewFieldVisiblePipe } from '../../../pipes/brew/brewFieldVisible';
import { BrewFunction } from '../../../pipes/brew/brewFunction';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { PreparationFunction } from '../../../pipes/preparation/preparationFunction';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { BrewTrackingService } from '../../../services/brewTracking/brew-tracking.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { BrewActionRunner } from '../../../stores/brews/brew-action-runner';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { DeleteCommands } from '../../../stores/delete-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ActionsPopoverComponent } from '../../actions-popover/actions-popover.component';
import { BrewShareComponent } from '../../brew-share/brew-share.component';
import { BrewInformationComponent } from '../brew-information.component';

describe('BrewInformationComponent', () => {
  let fixture: ComponentFixture<BrewInformationComponent>;
  let uiHelper: jasmine.SpyObj<UIHelper>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let settings: Settings;
  const storedSettings = signal(new Settings());
  /** The settings as the store hands them out after a change. */
  const changeSettings = (change: Partial<Settings>) =>
    storedSettings.set(Object.assign(new Settings(), settings, change));
  /** Runs an action of the menu on the brew the card shows, as the card does. */
  const run = (action: BREW_ACTION) =>
    TestBed.inject(BrewActionRunner).run(
      action,
      fixture.componentInstance.brew(),
    );

  beforeEach(async () => {
    settings = new Settings();
    storedSettings.set(settings);
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'openExternalWebpage',
      'copyData',
    ]);
    settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(settings);

    TestBed.overrideComponent(BrewInformationComponent, {
      set: {
        imports: [
          NgTemplateOutlet,
          NgClass,
          TranslatePipe,
          FormatDatePipe,
          ToFixedPipe,
          BrewFieldVisiblePipe,
          BrewFunction,
          BeanFunction,
          PreparationFunction,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });

    await TestBed.configureTestingModule({
      imports: [BrewInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: UISettingsStorage,
          useValue: settingsStorage,
        },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        {
          provide: UIBrewHelper,
          useValue: jasmine.createSpyObj('UIBrewHelper', [
            'detailBrew',
            'editBrew',
            'rateBrew',
            'repeatBrew',
            'canBrewIfNotShowMessage',
            'cupBrew',
            'copyBrewToRepeat',
            'repeatBeansState',
            'checkIfBeanPackageIsConsumedTriggerMessageAndArchive',
          ]),
        },
        {
          provide: BrewCommands,
          useValue: jasmine.createSpyObj('BrewCommands', [
            'add',
            'setFavourite',
            'setBestBrew',
          ]),
        },
        {
          provide: DeleteCommands,
          useValue: jasmine.createSpyObj('DeleteCommands', ['deleteBrew']),
        },
        {
          provide: UIToast,
          useValue: jasmine.createSpyObj('UIToast', ['showInfoToast']),
        },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
        },
        {
          provide: UIAlert,
          useValue: jasmine.createSpyObj('UIAlert', [
            'showLoadingSpinner',
            'hideLoadingSpinner',
            'isLoadingSpinnerShown',
            'withLoadingSpinner',
            'showConfirm',
            'showMessage',
          ]),
        },
        {
          provide: UIImage,
          useValue: jasmine.createSpyObj('UIImage', ['viewPhotos']),
        },
        {
          provide: ModalController,
          useValue: jasmine.createSpyObj('ModalController', ['create']),
        },
        { provide: UIHelper, useValue: uiHelper },
        {
          provide: UIPreparationHelper,
          useValue: { doMachineSpecificSyncs: () => Promise.resolve() },
        },
        { provide: BeanCommands, useValue: {} },
        {
          provide: BrewTrackingService,
          useValue: jasmine.createSpyObj('BrewTrackingService', ['trackBrew']),
        },
        {
          provide: UIHealthKit,
          useValue: jasmine.createSpyObj('UIHealthKit', [
            'trackCaffeineConsumption',
          ]),
        },
        {
          provide: UIFileHelper,
          useValue: jasmine.createSpyObj('UIFileHelper', [
            'readInternalJSONFile',
          ]),
        },
        {
          provide: VisualizerService,
          useValue: jasmine.createSpyObj('VisualizerService', [
            'uploadToVisualizer',
          ]),
        },
        {
          provide: UIGraphHelper,
          useValue: jasmine.createSpyObj('UIGraphHelper', ['detailBrewGraph']),
        },
      ],
    }).compileComponents();
  });

  beforeEach(() => {
    BrewInstanceHelper.setEntryAmountBackToZero();
    fixture = TestBed.createComponent(BrewInformationComponent);
  });

  afterEach(() => {
    (UIBeanStorage as any).instance = undefined;
    (UIPreparationStorage as any).instance = undefined;
    (UIMillStorage as any).instance = undefined;
  });

  function render(brew: Brew): void {
    fixture.componentRef.setInput('brew', brew);
    fixture.componentRef.setInput('collapsed', false);
    fixture.detectChanges();
  }

  function makeBrew(imported?: Brew['customInformation']['imported']): Brew {
    const bean = new Bean();
    bean.config.uuid = 'bean-1';
    bean.name = 'Filter roast';

    const preparation = new Preparation();
    preparation.config.uuid = 'preparation-1';
    preparation.name = 'Pour over';

    const mill = new Mill();
    mill.config.uuid = 'mill-1';
    mill.name = 'Hand grinder';

    (UIBeanStorage as any).instance = { getByUUID: () => bean };
    (UIPreparationStorage as any).instance = { getByUUID: () => preparation };
    (UIMillStorage as any).instance = { getByUUID: () => mill };

    const brew = new Brew();
    brew.config.uuid = 'brew-1';
    brew.config.unix_timestamp = 1_800_000_000;
    brew.bean = bean.config.uuid;
    brew.method_of_preparation = preparation.config.uuid;
    brew.mill = mill.config.uuid;
    brew.grind_weight = 18;
    brew.brew_quantity = 300;
    brew.customInformation.imported = imported;

    return brew;
  }

  it('renders the sender name and device when provenance is present', () => {
    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        device: 'Countertop brewer',
        schema: 1,
        params: { opaque: 'do not render' },
      }),
    );

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('BREW_IMPORTED_FROM');
    expect(text).toContain('Any Sender');
    expect(text).toContain('Countertop brewer');
    expect(text).not.toContain('do not render');
  });

  it('renders without provenance as before and does not throw', () => {
    expect(() => render(makeBrew())).not.toThrow();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Filter roast');
    expect(
      fixture.nativeElement.querySelector('.brew-imported-chip'),
    ).toBeNull();
  });

  it('renders a tappable chip only when sourceUrl is present', () => {
    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        sourceUrl: 'https://example.com/brews/1',
        schema: 1,
      }),
    );

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-link"]',
      ),
    ).not.toBeNull();

    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        schema: 1,
      }),
    );

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-link"]',
      ),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-chip"]',
      ),
    ).not.toBeNull();
  });

  it('opens the sourceUrl exactly once when the tappable chip is pressed', () => {
    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        sourceUrl: 'https://example.com/brews/1',
        schema: 1,
      }),
    );

    fixture.nativeElement
      .querySelector('[data-testid="brew-imported-source-link"]')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(uiHelper.openExternalWebpage.calls.count()).toBe(1);
    expect(uiHelper.openExternalWebpage.calls.argsFor(0)).toEqual([
      'https://example.com/brews/1',
    ]);
  });

  it('renders a non-tappable chip for an unsafe stored sourceUrl', () => {
    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        sourceUrl: 'javascript:alert(1)//http',
        schema: 1,
      }),
    );

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-link"]',
      ),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-chip"]',
      ),
    ).not.toBeNull();
    expect(uiHelper.openExternalWebpage.calls.count()).toBe(0);
  });

  it('renders a non-tappable chip for an address that hides its host behind a name', () => {
    render(
      makeBrew({
        source: 'unknown-sender',
        sourceName: 'Any Sender',
        sourceUrl: 'https://known.app@other.example/',
        schema: 1,
      }),
    );

    const chip = (kind: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `[data-testid="brew-imported-source-${kind}"]`,
      );
    expect(chip('link')).toBeNull();
    expect(chip('chip')).not.toBeNull();
  });

  it('renders a non-tappable chip for a non-string stored sourceUrl', () => {
    expect(() =>
      render(
        makeBrew({
          source: 'unknown-sender',
          sourceName: 'Any Sender',
          sourceUrl: 42,
          schema: 1,
        } as any),
      ),
    ).not.toThrow();

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-link"]',
      ),
    ).toBeNull();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="brew-imported-source-chip"]',
      ),
    ).not.toBeNull();
  });

  it('does not render a chip when the stored sourceName is missing', () => {
    expect(() =>
      render(
        makeBrew({
          source: 'unknown-sender',
          schema: 1,
        } as any),
      ),
    ).not.toThrow();

    expect(
      fixture.nativeElement.querySelector('.brew-imported-chip'),
    ).toBeNull();
  });

  it('does not render a chip when the stored sourceName is blank', () => {
    expect(() =>
      render(
        makeBrew({
          source: 'unknown-sender',
          sourceName: '   ',
          schema: 1,
        }),
      ),
    ).not.toThrow();

    expect(
      fixture.nativeElement.querySelector('.brew-imported-chip'),
    ).toBeNull();
  });

  it('omits the device segment when the stored device is not a string', () => {
    expect(() =>
      render(
        makeBrew({
          source: 'unknown-sender',
          sourceName: 'Any Sender',
          device: { label: 'Countertop brewer' },
          schema: 1,
        } as any),
      ),
    ).not.toThrow();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Any Sender');
    expect(text).not.toContain('[object Object]');
    expect(text).not.toContain('Countertop brewer');
  });

  it('falls back to text for an unknown source', () => {
    render(
      makeBrew({
        source: 'not-in-lookup',
        sourceName: 'Unlisted Brewer App',
        schema: 1,
      }),
    );

    expect(fixture.nativeElement.textContent).toContain('Unlisted Brewer App');
  });

  it('keeps an over-long sourceName escaped inside the chip layout', () => {
    const sourceName = `<img src=x onerror=alert(1)> ${'Sender '.repeat(80)}`;

    render(
      makeBrew({
        source: 'not-in-lookup',
        sourceName,
        schema: 1,
      }),
    );

    const chip = fixture.nativeElement.querySelector('.brew-imported-chip');
    expect(chip.textContent).toContain(sourceName);
    expect(chip.querySelector('img')).toBeNull();
    expect(chip.querySelector('.brew-imported-chip-label')).not.toBeNull();
  });

  it('reads the bean, grinder and method again for a new copy of the brew', () => {
    const millName = () =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-col'),
      )
        .find((col) => col.textContent.includes('BREW_DATA_MILL'))
        ?.querySelector('ion-text')
        .textContent.trim();
    render(makeBrew());
    expect(fixture.componentInstance.bean().name).toBe('Filter roast');
    expect(millName()).toBe('Hand grinder');

    // A change of the storages empties the cache of the brew instances.
    BrewInstanceHelper.setEntryAmountBackToZero();
    const copy = makeBrew();
    copy.getBean().name = 'Espresso roast';
    copy.getMill().name = 'Electric grinder';
    copy.getPreparation().name = 'Espresso';
    fixture.componentRef.setInput('brew', copy);
    fixture.detectChanges();

    const card = fixture.componentInstance;
    expect(card.bean().name).toBe('Espresso roast');
    expect(card.mill().name).toBe('Electric grinder');
    expect(card.preparation().name).toBe('Espresso');
    expect(millName()).toBe('Electric grinder');
  });

  it('shows the method always and the grinder speed with the grind size, as neither has a switch of its own', () => {
    const column = (label: string) =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-col'),
      )
        .find((col) => col.textContent.includes(label))
        ?.querySelector('ion-text')
        .textContent.replace(/\s+/g, ' ')
        .trim();
    Object.assign(settings.visible_list_view_parameters, {
      method_of_preparation: false,
      mill_speed: false,
      grind_size: true,
    });
    const brew = makeBrew();
    brew.grind_size = '12';
    brew.mill_speed = 800;
    render(brew);

    expect(column('BREW_DATA_PREPARATION_METHOD')).toBe('Pour over');
    expect(column('BREW_DATA_GRIND_SIZE')).toBe('12 @ 800');

    const fed = makeBrew();
    Object.assign(fed, { grind_size: '12', mill_speed: 800, mill_feed: 60 });
    render(fed);
    expect(column('BREW_DATA_GRIND_SIZE')).toBe('12 @ 800 · MILL_FEED_SHORT');
  });

  it('applies best-brew and favourite-brew classes on the card for brew layout', () => {
    const brew = makeBrew();
    brew.best_brew = true;
    brew.favourite = true;
    render(brew);

    const card = fixture.nativeElement.querySelector('ion-card.brew-layout');
    expect(card).not.toBeNull();
    expect(card.classList.contains('best-brew')).toBeTrue();
    expect(card.classList.contains('favourite-brew')).toBeTrue();
  });

  // Two frames: the observer reports a size after the layout of a frame.
  const nextFrames = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );

  it('gives the graph the height of the card once measured, without a timer, and follows its size', async () => {
    const brew = makeBrew();
    brew.flow_profile = 'flow.json';
    render(brew);
    const element = fixture.nativeElement as HTMLElement;
    const graph = () =>
      element.querySelector<HTMLElement & { chartHeight: number }>(
        'graph-display-card',
      );
    expect(graph()).toBeNull();

    await nextFrames();
    fixture.detectChanges();

    const container = element.querySelector<HTMLElement>('div');
    expect(graph()).not.toBeNull();
    expect(graph().chartHeight).toBe(container.offsetHeight - 50);

    container.style.height = `${container.offsetHeight + 40}px`;
    await nextFrames();
    fixture.detectChanges();

    expect(graph().chartHeight).toBe(container.offsetHeight - 50);
  });

  it('stops measuring once the card is gone', async () => {
    const disconnect = spyOn(
      ResizeObserver.prototype,
      'disconnect',
    ).and.callThrough();
    const brew = makeBrew();
    brew.flow_profile = 'flow.json';
    render(brew);
    await nextFrames();

    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
  });

  it('applies best-brew and favourite-brew classes on the card for dashboard layout', () => {
    fixture.componentRef.setInput('layout', 'dashboard');
    const brew = makeBrew();
    brew.best_brew = true;
    brew.favourite = true;
    render(brew);

    const card = fixture.nativeElement.querySelector(
      'ion-card.dashboard-layout',
    );
    expect(card).not.toBeNull();
    expect(card.classList.contains('best-brew')).toBeTrue();
    expect(card.classList.contains('favourite-brew')).toBeTrue();
  });

  describe('writes', () => {
    type Spies = Record<string, jasmine.Spy>;
    let commands: Spies;
    let deletes: Spies;
    let alert: Spies;
    let toast: Spies;
    let brew: Brew;

    beforeEach(() => {
      commands = TestBed.inject(BrewCommands) as unknown as Spies;
      deletes = TestBed.inject(DeleteCommands) as unknown as Spies;
      alert = TestBed.inject(UIAlert) as unknown as Spies;
      toast = TestBed.inject(UIToast) as unknown as Spies;
      brew = makeBrew();
      render(brew);
    });

    describe('favourite', () => {
      it('marks the stored brew and reports it once saved, leaving the shown one to be read anew', async () => {
        commands.setFavourite.and.resolveTo(true);

        await run(BREW_ACTION.TOGGLE_FAVOURITE);

        expect(commands.setFavourite).toHaveBeenCalledOnceWith('brew-1', true);
        expect(toast.showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_FAVOURITE_ADDED',
        );
        expect(brew.favourite).toBeFalse();
      });

      it('takes the mark off', async () => {
        brew.favourite = true;
        commands.setFavourite.and.resolveTo(true);

        await run(BREW_ACTION.TOGGLE_FAVOURITE);

        expect(commands.setFavourite).toHaveBeenCalledOnceWith('brew-1', false);
        expect(toast.showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_FAVOURITE_REMOVED',
        );
      });

      it('tells the user and shows no success when nothing was saved', async () => {
        commands.setFavourite.and.resolveTo(false);

        await run(BREW_ACTION.TOGGLE_FAVOURITE);

        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(alert.showMessage).toHaveBeenCalledOnceWith(
          'STORAGE_SAVE_FAILED',
          undefined,
          undefined,
          true,
        );
      });
    });

    describe('best brew', () => {
      it('marks the brew with one command', async () => {
        commands.setBestBrew.and.resolveTo(true);

        await run(BREW_ACTION.TOGGLE_BEST_BREW);

        expect(commands.setBestBrew).toHaveBeenCalledOnceWith('brew-1', true);
        expect(alert.showMessage).not.toHaveBeenCalled();
      });

      it('takes the mark off again', async () => {
        brew.best_brew = true;
        commands.setBestBrew.and.resolveTo(true);

        await run(BREW_ACTION.TOGGLE_BEST_BREW);

        expect(commands.setBestBrew).toHaveBeenCalledOnceWith('brew-1', false);
      });

      it('tells the user when nothing was saved', async () => {
        commands.setBestBrew.and.resolveTo(false);

        await run(BREW_ACTION.TOGGLE_BEST_BREW);

        expect(brew.best_brew).toBeFalse();
        expect(alert.showMessage).toHaveBeenCalledOnceWith(
          'STORAGE_SAVE_FAILED',
          undefined,
          undefined,
          true,
        );
      });

      it('adds no message of its own when the storage has told the user', async () => {
        commands.setBestBrew.and.resolveTo(false);
        spyOn(StorageClass, 'getMessagesShown').and.returnValues(3, 4);

        await run(BREW_ACTION.TOGGLE_BEST_BREW);

        expect(alert.showMessage).not.toHaveBeenCalled();
      });
    });

    describe('delete', () => {
      beforeEach(() => {
        alert.showConfirm.and.resolveTo('YES');
      });

      it('deletes the brew after asking and reports it', async () => {
        deletes.deleteBrew.and.resolveTo('deleted');

        await run(BREW_ACTION.DELETE);

        expect(deletes.deleteBrew).toHaveBeenCalledOnceWith('brew-1');
        expect(toast.showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BREW_DELETED_SUCCESSFULLY',
        );
        expect(alert.showMessage).not.toHaveBeenCalled();
      });

      it('deletes nothing when the user does not confirm', async () => {
        alert.showConfirm.and.resolveTo('NO');

        await run(BREW_ACTION.DELETE);

        expect(deletes.deleteBrew).not.toHaveBeenCalled();
      });

      it('tells the user and shows no success when it was not deleted', async () => {
        deletes.deleteBrew.and.resolveTo('failed');

        await run(BREW_ACTION.DELETE);

        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(alert.showMessage).toHaveBeenCalledOnceWith(
          'ERROR_OCCURED',
          'CARE',
          undefined,
          true,
        );
      });

      it('adds no message of its own when the storage has told the user', async () => {
        deletes.deleteBrew.and.resolveTo('reported');

        await run(BREW_ACTION.DELETE);

        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(alert.showMessage).not.toHaveBeenCalled();
      });

      function pickFromMenu(role: BREW_ACTION): void {
        (
          TestBed.inject(UIBrewHelper) as unknown as {
            fieldVisible: () => boolean;
          }
        ).fieldVisible = () => true;
        spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(role);
      }

      it('emits nothing from the menu once the list has taken the deleted card away', async () => {
        pickFromMenu(BREW_ACTION.DELETE);
        const warn = spyOn(console, 'warn');
        deletes.deleteBrew.and.callFake(() => {
          fixture.destroy();
          return Promise.resolve('deleted');
        });

        await fixture.componentInstance.showBrewActions(
          new MouseEvent('click'),
        );

        expect(deletes.deleteBrew).toHaveBeenCalledOnceWith('brew-1');
        expect(warn).not.toHaveBeenCalledWith(jasmine.stringMatching('NG0953'));
      });

      it('still reports the action of a card that stays', async () => {
        pickFromMenu(BREW_ACTION.DELETE);
        const card = fixture.componentInstance;
        const actions: unknown[] = [];
        card.brewAction.subscribe((action) => actions.push(action));
        deletes.deleteBrew.and.resolveTo('failed');

        await card.showBrewActions(new MouseEvent('click'));

        expect(actions).toEqual([[BREW_ACTION.DELETE, brew]]);
      });
    });

    it('emits no edit once the card is gone after the long press', async () => {
      const warn = spyOn(console, 'warn');
      (TestBed.inject(UIBrewHelper) as unknown as Spies).editBrew.and.callFake(
        () => {
          fixture.destroy();
          return Promise.resolve();
        },
      );

      await fixture.componentInstance.longPressEditBrew(
        new MouseEvent('click'),
      );

      expect(warn).not.toHaveBeenCalledWith(jasmine.stringMatching('NG0953'));
    });
  });

  describe('fast repeat', () => {
    type Spies = Record<string, jasmine.Spy>;
    let brewHelper: Spies;
    let commands: Spies;
    let alert: Spies;
    let toast: Spies;
    let tracking: Spies;

    beforeEach(() => {
      brewHelper = TestBed.inject(UIBrewHelper) as unknown as Spies;
      commands = TestBed.inject(BrewCommands) as unknown as Spies;
      alert = TestBed.inject(UIAlert) as unknown as Spies;
      toast = TestBed.inject(UIToast) as unknown as Spies;
      tracking = TestBed.inject(BrewTrackingService) as unknown as Spies;
      brewHelper.canBrewIfNotShowMessage.and.returnValue(true);
    });

    it('stores the copy and reports the repeat', async () => {
      const copy = makeBrew();
      const stored = makeBrew();
      render(makeBrew());
      brewHelper.copyBrewToRepeat.and.returnValue(copy);
      commands.add.and.resolveTo({ entry: stored, saved: true });

      await run(BREW_ACTION.FAST_REPEAT);

      expect(commands.add).toHaveBeenCalledTimes(1);
      expect(commands.add.calls.mostRecent().args[0]).toBe(copy);
      expect(tracking.trackBrew).toHaveBeenCalledTimes(1);
      expect(tracking.trackBrew.calls.mostRecent().args[0]).toBe(stored);
      expect(toast.showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_BREW_REPEATED_SUCCESSFULLY',
      );
      expect(alert.showMessage).not.toHaveBeenCalled();
    });

    it('tells the user when bean, mill or preparation of the brew are gone and stores nothing', async () => {
      render(makeBrew());
      brewHelper.copyBrewToRepeat.and.returnValue(undefined);

      await run(BREW_ACTION.FAST_REPEAT);

      expect(alert.showMessage).toHaveBeenCalledOnceWith(
        'BREW_REPEAT_MISSING_DATA',
        undefined,
        undefined,
        true,
      );
      expect(commands.add).not.toHaveBeenCalled();
      expect(toast.showInfoToast).not.toHaveBeenCalled();
    });

    it('stops with a message and stores nothing when a bean of the brew is archived', async () => {
      render(makeBrew());
      brewHelper.repeatBeansState.and.returnValue('archived');
      brewHelper.copyBrewToRepeat.and.returnValue(makeBrew());

      await run(BREW_ACTION.FAST_REPEAT);

      expect(alert.showMessage).toHaveBeenCalledOnceWith(
        'BREW_REPEAT_ARCHIVED_BEAN',
        undefined,
        undefined,
        true,
      );
      expect(commands.add).not.toHaveBeenCalled();
      expect(toast.showInfoToast).not.toHaveBeenCalled();
    });

    it('adds no message of its own when the storage has told the user that the repeat was not saved', async () => {
      const copy = makeBrew();
      render(makeBrew());
      brewHelper.copyBrewToRepeat.and.returnValue(copy);
      commands.add.and.resolveTo({ entry: copy, saved: false });
      spyOn(StorageClass, 'getMessagesShown').and.returnValues(3, 4);

      await run(BREW_ACTION.FAST_REPEAT);

      expect(alert.showMessage).not.toHaveBeenCalled();
      expect(tracking.trackBrew).not.toHaveBeenCalled();
      expect(toast.showInfoToast).not.toHaveBeenCalled();
    });

    it('tells the user itself when the repeat was not saved and the storage stayed silent', async () => {
      const copy = makeBrew();
      render(makeBrew());
      brewHelper.copyBrewToRepeat.and.returnValue(copy);
      commands.add.and.resolveTo({ entry: copy, saved: false });
      // A collection that was not read reports its refused writes only once
      spyOn(StorageClass, 'getMessagesShown').and.returnValue(4);

      await run(BREW_ACTION.FAST_REPEAT);

      expect(alert.showMessage).toHaveBeenCalledOnceWith(
        'STORAGE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(tracking.trackBrew).not.toHaveBeenCalled();
      expect(toast.showInfoToast).not.toHaveBeenCalled();
    });
  });

  describe('Visualizer upload', () => {
    type Spies = Record<string, jasmine.Spy>;
    let alert: Spies;
    let visualizer: Spies;

    beforeEach(() => {
      alert = TestBed.inject(UIAlert) as unknown as Spies;
      visualizer = TestBed.inject(VisualizerService) as unknown as Spies;
      alert.withLoadingSpinner.and.callFake(
        UIAlert.prototype.withLoadingSpinner.bind(alert) as (
          action: () => Promise<unknown>,
        ) => Promise<unknown>,
      );
      render(makeBrew());
    });

    it('uploads the brew under the spinner', async () => {
      visualizer.uploadToVisualizer.and.resolveTo();

      await run(BREW_ACTION.VISUALIZER);

      expect(visualizer.uploadToVisualizer).toHaveBeenCalledOnceWith(
        fixture.componentInstance.brew(),
      );
      expect(alert.showLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(alert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
    });

    it('closes the spinner and settles when the upload or its save fails', async () => {
      visualizer.uploadToVisualizer.and.rejectWith(
        new Error('Visualizer id not saved'),
      );

      await expectAsync(run(BREW_ACTION.VISUALIZER)).toBeResolved();

      expect(alert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
    });
  });

  describe('share as image', () => {
    it('offers the picture in the menu and opens it with the brew', async () => {
      const brew = makeBrew();
      render(brew);
      (TestBed.inject(UIBrewHelper) as any).fieldVisible = () => true;
      const pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(
        BREW_ACTION.SHARE,
      );
      const open = spyOn(BrewShareComponent, 'open').and.resolveTo();

      await fixture.componentInstance.showBrewActions(new MouseEvent('click'));

      const share = pick.calls
        .mostRecent()
        .args[1].items.find(
          (item) =>
            item.itemType === 'action' &&
            item.role === (BREW_ACTION.SHARE as string),
        );
      expect(share).toEqual(
        jasmine.objectContaining({ translationKey: 'SHARE_CARD.MENU' }),
      );
      expect(open).toHaveBeenCalledOnceWith(jasmine.anything(), brew, false);
    });
  });

  it('shows the whole menu of a brew in its order', async () => {
    const brew = makeBrew();
    brew.flow_profile = 'brews/flow.json';
    brew.coordinates.latitude = 48.1;
    brew.attachments = ['photo.jpg'];
    brew.favourite = true;
    render(brew);
    Object.assign(TestBed.inject(UIBrewHelper), { fieldVisible: () => true });
    changeSettings({
      fast_brew_repeat: true,
      best_brew: true,
      track_brew_coordinates: true,
      visualizer_active: true,
      visualizer_upload_automatic: false,
      visualizer_username: 'user',
      visualizer_password: 'secret',
    });
    const pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(
      undefined,
    );

    await fixture.componentInstance.showBrewActions(new MouseEvent('click'));

    expect(
      pick.calls
        .mostRecent()
        .args[1].items.filter(
          (item) => item.itemType === 'action' && item.visible !== false,
        )
        .map((item) =>
          item.itemType === 'action'
            ? [item.role, item.translationKey, item.icon]
            : [],
        ),
    ).toEqual([
      [
        BREW_ACTION.REPEAT,
        'POPOVER_BREWS_OPTION_REPEAT',
        'beanconqueror-repeat',
      ],
      [
        BREW_ACTION.FAST_REPEAT,
        'POPOVER_BREWS_OPTION_FAST_REPEAT',
        'beanconqueror-nodo-repeat-one',
      ],
      [
        BREW_ACTION.TOGGLE_FAVOURITE,
        'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
        'heart',
      ],
      [BREW_ACTION.TOGGLE_BEST_BREW, 'POPOVER_BEST_BREW', 'trophy-outline'],
      [
        BREW_ACTION.DETAIL,
        'POPOVER_BREWS_OPTION_DETAIL',
        'beanconqueror-detail',
      ],
      [BREW_ACTION.EDIT, 'POPOVER_BREWS_OPTION_EDIT', 'beanconqueror-edit'],
      [
        BREW_ACTION.RATING,
        'BREW_DATA_RATING',
        'beanconqueror-brew-rating-empty',
      ],
      [
        BREW_ACTION.CUPPING,
        'POPOVER_BREWS_OPTION_CUPPING',
        'beanconqueror-nodo-chart-radar',
      ],
      [BREW_ACTION.SHARE, 'SHARE_CARD.MENU', 'share-outline'],
      [
        BREW_ACTION.SHOW_MAP_COORDINATES,
        'POPOVER_BREWS_OPTION_MAP_COORDINATES',
        'beanconqueror-map',
      ],
      [
        BREW_ACTION.PHOTO_GALLERY,
        'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        'beanconqueror-photo-gallery',
      ],
      [
        BREW_ACTION.VISUALIZER,
        'MANUAL_EXPORT_TO_VISUALIZER',
        'beanconqueror-visualizer',
      ],
      [BREW_ACTION.SHOW_GRAPH, 'SHOW_GRAPH', 'analytics-outline'],
      [
        BREW_ACTION.DELETE,
        'POPOVER_BREWS_OPTION_DELETE',
        'beanconqueror-delete',
      ],
    ]);
  });

  describe('grind setting', () => {
    function grindColumn(grindSize: unknown): HTMLElement | undefined {
      const brew = makeBrew();
      brew.grind_size = grindSize as string;
      render(brew);
      return Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-col'),
      ).find((col) => col.textContent.includes('BREW_DATA_GRIND_SIZE'));
    }

    it('shows a grind setting of 0, stored as number or text', () => {
      expect(grindColumn(0)?.querySelector('ion-text').textContent.trim()).toBe(
        '0',
      );
      expect(
        grindColumn('0')?.querySelector('ion-text').textContent.trim(),
      ).toBe('0');
    });

    it('hides an empty grind setting', () => {
      expect(grindColumn('')).toBeUndefined();
    });
  });

  describe('values of the card', () => {
    /** The brew of makeBrew() with the preparation of the given style. */
    function brewOfStyle(style: PREPARATION_STYLE_TYPE): Brew {
      const brew = makeBrew();
      (UIPreparationStorage as any).instance.getByUUID().style_type = style;
      return brew;
    }

    function column(brew: Brew, headline: string): string | undefined {
      render(brew);
      return Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-col'),
      )
        .find((col) => col.textContent.includes(headline))
        ?.querySelector('ion-text')
        .textContent.replace(/\s+/g, ' ')
        .trim();
    }
    const tdsAndYield = (brew: Brew) => column(brew, 'BREW_DATA_TDS_EY');
    const inAndOut = (brew: Brew) => column(brew, 'BREW_DATA_IN_OUT_BR');

    it('shows TDS and extraction yield of a brew with TDS and beverage quantity', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.POUR_OVER);
      brew.tds = 1.38;
      brew.brew_beverage_quantity = 230;

      expect(tdsAndYield(brew)).toBe('1.38, %17.63');
    });

    it('takes the amount of water for the extraction yield of an immersion brew', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.FULL_IMMERSION);
      brew.tds = 1.3;
      brew.brew_beverage_quantity = 250;

      expect(tdsAndYield(brew)).toBe('1.3, %21.67');
    });

    it('hides TDS and extraction yield without a TDS', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.POUR_OVER);
      brew.brew_beverage_quantity = 230;

      expect(tdsAndYield(brew)).toBeUndefined();
    });

    it('hides TDS and extraction yield without a beverage quantity, also for an immersion brew', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.FULL_IMMERSION);
      brew.tds = 1.3;

      expect(tdsAndYield(brew)).toBeUndefined();
    });

    it('shows dose and amount of water with its unit for a filter brew', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.POUR_OVER);
      brew.brew_quantity_type = 'ML' as BREW_QUANTITY_TYPES_ENUM;
      brew.brew_beverage_quantity = 280;

      expect(inAndOut(brew)).toBe('18g / 300ml (1 : 16.7)');
    });

    it('shows dose and beverage quantity with its unit for an espresso', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.ESPRESSO);
      brew.brew_beverage_quantity = 36;
      brew.brew_beverage_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;

      expect(inAndOut(brew)).toBe('18g / 36g (1 : 2.00)');
    });

    it('shows grams as g for a shot the barista mode stored with the old value', () => {
      const brew = brewOfStyle(PREPARATION_STYLE_TYPE.ESPRESSO);
      brew.brew_beverage_quantity = 36;
      brew.brew_beverage_quantity_type = 'gr' as BREW_QUANTITY_TYPES_ENUM;

      expect(inAndOut(brew)).toBe('18g / 36g (1 : 2.00)');
    });

    it('shows dose and beverage quantity with the decimal sign of the app language', () => {
      TestBed.inject(TranslateService).use('de');
      const espresso = brewOfStyle(PREPARATION_STYLE_TYPE.ESPRESSO);
      espresso.grind_weight = 18.5;
      espresso.brew_beverage_quantity = 40.3;
      espresso.brew_beverage_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;

      expect(inAndOut(espresso)).toBe('18,5g / 40,3g (1 : 2,18)');
    });

    it('shows the amount of water with the decimal sign of the app language', () => {
      TestBed.inject(TranslateService).use('de');
      const filter = brewOfStyle(PREPARATION_STYLE_TYPE.POUR_OVER);
      filter.brew_quantity = 250.5;
      filter.brew_quantity_type = 'ML' as BREW_QUANTITY_TYPES_ENUM;

      expect(inAndOut(filter)).toContain('18g / 250,5ml');
    });
  });

  describe('without zone.js', () => {
    interface FieldVisible {
      fieldVisible: () => boolean;
    }
    const helper = () =>
      TestBed.inject(UIBrewHelper) as unknown as Record<string, jasmine.Spy>;
    const spyOf = (token: unknown, name: string): jasmine.Spy =>
      TestBed.inject<Record<string, jasmine.Spy>>(token as never)[name];
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    const collect = () => {
      const actions: unknown[] = [];
      fixture.componentInstance.brewAction.subscribe((action) =>
        actions.push(action),
      );
      return actions;
    };

    it('shows the cupped flavors of each new brew handed in', () => {
      const brew = makeBrew();
      brew.cupped_flavor.custom_flavors = ['Cherry'];
      render(brew);
      expect(text()).toContain('Cherry');

      BrewInstanceHelper.setEntryAmountBackToZero();
      const copy = makeBrew();
      copy.cupped_flavor.custom_flavors = ['Plum'];
      copy.cupped_flavor.predefined_flavors = { 5: true };
      fixture.componentRef.setInput('brew', copy);
      fixture.detectChanges();

      expect(text()).not.toContain('Cherry');
      expect(text()).toContain('Plum,CUPPING_5');
    });

    it('shows the rating as a number while the settings have their own range', () => {
      settings.visible_list_view_parameters.rating = true;
      const brew = makeBrew();
      brew.rating = 3;
      render(brew);
      const badge = () =>
        (fixture.nativeElement as HTMLElement).querySelector('ion-badge');
      expect(badge()).toBeNull();

      changeSettings({ brew_rating: 10, brew_rating_steps: 1 });
      fixture.detectChanges();
      expect(badge()?.textContent.trim()).toBe('3');

      changeSettings({ brew_rating: 5, brew_rating_steps: 0.25 });
      fixture.detectChanges();
      expect(badge()).not.toBeNull();

      changeSettings({ brew_rating: 5, brew_rating_steps: 0.5 });
      fixture.detectChanges();
      expect(badge()).toBeNull();
    });

    it('follows a change of the settings without a new brew', () => {
      settings.visible_list_view_parameters.rating = true;
      settings.brew_rating = 10;
      const brew = makeBrew();
      brew.rating = 3;
      render(brew);
      const badge = () =>
        (fixture.nativeElement as HTMLElement).querySelector('ion-badge');
      expect(badge()?.textContent.trim()).toBe('3');

      changeSettings({
        visible_list_view_parameters: {
          ...settings.visible_list_view_parameters,
          rating: false,
        },
      });
      fixture.detectChanges();

      expect(badge()).toBeNull();
    });

    it('folds the details away when the list collapses its cards', () => {
      render(makeBrew());
      const rule = () =>
        (fixture.nativeElement as HTMLElement).querySelector('hr');
      expect(rule()).not.toBeNull();

      fixture.componentRef.setInput('collapsed', true);
      fixture.detectChanges();

      expect(rule()).toBeNull();
    });

    it('tells the list which brew was opened', async () => {
      const brew = makeBrew();
      render(brew);
      const actions = collect();

      await fixture.componentInstance.showBrew();

      expect(helper().detailBrew).toHaveBeenCalledOnceWith(brew);
      expect(actions).toEqual([[BREW_ACTION.DETAIL, brew]]);
    });

    it('tells the list about the action picked from the menu once it ran', async () => {
      const brew = makeBrew();
      render(brew);
      (TestBed.inject(UIBrewHelper) as unknown as FieldVisible).fieldVisible =
        () => true;
      spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(BREW_ACTION.EDIT);
      const actions = collect();

      await fixture.componentInstance.showBrewActions(new MouseEvent('click'));

      expect(helper().editBrew).toHaveBeenCalledOnceWith(brew);
      expect(actions).toEqual([[BREW_ACTION.EDIT, brew]]);
    });

    it('tells the list nothing when the menu is closed without a pick', async () => {
      render(makeBrew());
      (TestBed.inject(UIBrewHelper) as unknown as FieldVisible).fieldVisible =
        () => true;
      spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(undefined);
      const actions = collect();

      await fixture.componentInstance.showBrewActions(new MouseEvent('click'));

      expect(actions).toEqual([]);
    });

    it('opens the brew to edit on a long press and tells the list', async () => {
      const brew = makeBrew();
      render(brew);
      const actions = collect();

      await fixture.componentInstance.longPressEditBrew(
        new MouseEvent('click'),
      );

      expect(helper().editBrew).toHaveBeenCalledOnceWith(brew);
      expect(actions).toEqual([[BREW_ACTION.EDIT, brew]]);
    });

    describe('runs the action picked from the menu', () => {
      const cases: [BREW_ACTION, () => jasmine.Spy][] = [
        [BREW_ACTION.REPEAT, () => helper().repeatBrew],
        [BREW_ACTION.DETAIL, () => helper().detailBrew],
        [BREW_ACTION.RATING, () => helper().rateBrew],
        [BREW_ACTION.CUPPING, () => helper().cupBrew],
        [BREW_ACTION.PHOTO_GALLERY, () => spyOf(UIImage, 'viewPhotos')],
        [BREW_ACTION.SHOW_GRAPH, () => spyOf(UIGraphHelper, 'detailBrewGraph')],
        [
          BREW_ACTION.TOGGLE_FAVOURITE,
          () => spyOf(BrewCommands, 'setFavourite'),
        ],
        [
          BREW_ACTION.TOGGLE_BEST_BREW,
          () => spyOf(BrewCommands, 'setBestBrew'),
        ],
        [BREW_ACTION.DELETE, () => spyOf(UIAlert, 'showConfirm')],
        [BREW_ACTION.FAST_REPEAT, () => helper().canBrewIfNotShowMessage],
        [
          BREW_ACTION.SHOW_MAP_COORDINATES,
          () => spyOf(UIHelper, 'openExternalWebpage'),
        ],
        [
          BREW_ACTION.SHOW_VISUALIZER,
          () => spyOf(UIHelper, 'openExternalWebpage'),
        ],
      ];
      for (const [action, called] of cases) {
        it(action, async () => {
          const brew = makeBrew();
          brew.customInformation.visualizer_id = 'shot-1';
          render(brew);
          (
            TestBed.inject(UIBrewHelper) as unknown as FieldVisible
          ).fieldVisible = () => true;
          helper().canBrewIfNotShowMessage.and.returnValue(true);
          spyOf(BrewCommands, 'setFavourite').and.resolveTo(true);
          spyOf(BrewCommands, 'setBestBrew').and.resolveTo(true);
          spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(action);
          const actions = collect();

          await fixture.componentInstance.showBrewActions(
            new MouseEvent('click'),
          );

          expect(called()).toHaveBeenCalled();
          expect(actions).toEqual([[action, brew]]);
        });
      }
    });

    it('tracks the caffeine of a fast repeat when the settings ask for it', async () => {
      settings.track_caffeine_consumption = true;
      const copy = makeBrew();
      render(makeBrew());
      helper().canBrewIfNotShowMessage.and.returnValue(true);
      helper().copyBrewToRepeat.and.returnValue(copy);
      spyOf(BrewCommands, 'add').and.resolveTo({ entry: copy, saved: true });
      spyOn(copy, 'getCaffeineAmount').and.returnValue(120);

      await run(BREW_ACTION.FAST_REPEAT);

      expect(
        spyOf(UIHealthKit, 'trackCaffeineConsumption'),
      ).toHaveBeenCalledOnceWith(120, jasmine.any(Date));
      expect(
        helper().checkIfBeanPackageIsConsumedTriggerMessageAndArchive,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('options and roles', () => {
    // 15 January 2027, 09:20 in the time zone the tests run in.
    const time = new Date(2027, 0, 15, 9, 20).getTime() / 1000;

    beforeEach(() => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', {
        A11Y: {
          ARCHIVED_BREW: 'Archived brew',
          BREW_OPTIONS_FOR: 'Options for the brew of {{date}}',
          BREW_OPTIONS_FOR_BEAN: 'Options for the brew of {{date}}, {{bean}}',
        },
      });
      translate.use('en');
      settings.date_format = 'DD.MM.YYYY';
    });

    function show(brew: Brew, layout: 'brew' | 'dashboard'): HTMLElement {
      brew.config.unix_timestamp = time;
      fixture.componentRef.setInput('layout', layout);
      render(brew);
      return fixture.nativeElement as HTMLElement;
    }

    /** Ionic moves the name of ion-button to the button in its shadow root. */
    async function optionsName(card: HTMLElement): Promise<string> {
      const button = card
        .querySelector('ion-icon[name="beanconqueror-dots"]')
        .closest('ion-button');
      await new Promise((resolve) => setTimeout(resolve));
      return (
        button.shadowRoot
          ?.querySelector('button')
          ?.getAttribute('aria-label') ?? button.getAttribute('aria-label')
      );
    }

    // Brews of the same minute are told apart by their bean.
    for (const layout of ['brew', 'dashboard'] as const) {
      it(`names the options after the date and the bean of the brew (${layout})`, async () => {
        expect(await optionsName(show(makeBrew(), layout))).toBe(
          'Options for the brew of 15.01.2027 09:20, Filter roast',
        );
      });

      it(`names the options of a brew whose bean is gone by its date only (${layout})`, async () => {
        const brew = makeBrew();
        (UIBeanStorage as any).instance = { getByUUID: () => undefined };

        expect(await optionsName(show(brew, layout))).toBe(
          'Options for the brew of 15.01.2027 09:20',
        );
      });
    }

    it('is one entry on Home: a level-3 heading, no list, an archive mark but no button', () => {
      const brew = makeBrew();
      brew.getBean().finished = true;
      const card = show(brew, 'dashboard');

      const headings = card.querySelectorAll('[role="heading"]');
      expect(headings.length).toBe(1);
      expect(headings[0].getAttribute('aria-level')).toBe('3');
      expect(headings[0].textContent).toContain('Filter roast');
      expect(
        card.querySelectorAll('ion-list, [role="list"], [role="listitem"]')
          .length,
      ).toBe(0);
      // The mark sits where the options are; a tap on it reaches the card.
      expect(
        card.querySelector('ion-icon[name="beanconqueror-dots"]'),
      ).toBeNull();
      const mark = card
        .querySelector('ion-icon[name="archive"]')
        .closest('ion-button');
      expect(mark.hasAttribute('inert')).toBeTrue();
      expect(mark.hasAttribute('aria-label')).toBeFalse();
      expect(
        [...card.querySelectorAll('.visually-hidden')].map((hidden) =>
          hidden.textContent.trim(),
        ),
      ).toEqual(['Archived brew']);
    });
  });
  describe('with several beans', () => {
    function mixedBrew(): Brew {
      const brew = makeBrew();
      const beans: Record<string, Bean> = {};
      for (const [uuid, name] of [
        ['bean-1', 'Filter roast'],
        ['bean-2', 'Espresso roast'],
      ]) {
        beans[uuid] = new Bean();
        beans[uuid].config.uuid = uuid;
        beans[uuid].name = name;
        beans[uuid].roaster = 'Roastery ' + uuid;
        beans[uuid].frozenDate = '2026-01-01';
      }
      (UIBeanStorage as any).instance = {
        getByUUID: (uuid: string) => beans[uuid],
      };
      brew.bean_parts = [
        { bean: 'bean-1', grind_weight: 10 },
        { bean: 'bean-2', grind_weight: 8 },
      ];
      return brew;
    }

    it('names both beans with their shares, no roaster or frozen mark of one', () => {
      render(mixedBrew());

      const text = fixture.nativeElement.textContent;
      expect(text).toContain('Filter roast + Espresso roast');
      expect(text).toContain('Filter roast 10 g, Espresso roast 8 g');
      expect(text).not.toContain('Roastery');
      expect(
        fixture.nativeElement.querySelector(
          'ion-icon[name="beanconqueror-nodo-snowflake"]',
        ),
      ).toBeNull();
    });
  });
});
