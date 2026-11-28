import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Brew } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Settings } from '../../../classes/settings/settings';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { IBrew } from '../../../interfaces/brew/iBrew';
import { IMill } from '../../../interfaces/mill/iMill';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BeanStore } from '../../../stores/beans/bean.store';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import { DeleteCommands } from '../../../stores/delete-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  ActionsPopoverComponent,
  PopoverAction,
} from '../../actions-popover/actions-popover.component';
import { MillInformationCardComponent } from '../mill-information-card.component';

function storedBrew(fields: Partial<IBrew>, at: number): object {
  const brew = new Brew();
  Object.assign(brew, fields);
  brew.config.unix_timestamp = at;
  return JSON.parse(JSON.stringify(brew)) as object;
}

/** The brews as `UIBrewStorage` hands them out: stored form and instances. */
class BrewStorageFake {
  public readonly events = new Subject<unknown>();
  private instances: Brew[] = [];

  public constructor(public stored: object[]) {}

  public getRawEntries(): readonly unknown[] {
    return this.stored;
  }

  public getAllEntries(): Brew[] {
    if (this.instances.length <= 0) {
      this.instances = this.stored.map((entry) => {
        const brew = new Brew();
        brew.initializeByObject(entry as IBrew);
        return brew;
      });
    }
    return this.instances;
  }

  public attachOnEvent() {
    return this.events.asObservable();
  }

  public storageReady(): Promise<void> {
    return Promise.resolve();
  }

  public isRead(): boolean {
    return true;
  }

  public change(stored: object[]): void {
    this.stored = stored;
    this.instances = [];
    this.events.next({ type: 'UPDATE' });
  }
}

describe('MillInformationCardComponent - what the brews add up to', () => {
  const stored = [
    storedBrew({ mill: 'm1', bean: 'b1', grind_weight: 0.1 }, 100),
    storedBrew({ mill: 'm2', bean: 'b3', grind_weight: 50 }, 900),
    // The latest time twice: the brew stored first is the last use.
    storedBrew(
      { mill: 'm1', bean: 'b2', grind_weight: 0.2, grind_size: '12' },
      300,
    ),
    storedBrew(
      {
        mill: 'm1',
        bean: 'b1',
        grind_weight: 18,
        grind_size: '7',
        mill_speed: 900,
      },
      300,
    ),
    storedBrew({ mill: 'm1', bean: 'b1', grind_weight: 17.555 }, 200),
    // Fields missing, as in brews of older versions.
    { mill: 'm3', bean: 'gone', config: { uuid: 'x', unix_timestamp: 5 } },
    { mill: 'm3' },
    storedBrew({ mill: 'm4', bean: 'b2', grind_size: '3', mill_speed: 80 }, 10),
  ];
  let brews: BrewStorageFake;

  function card(uuid: string): MillInformationCardComponent {
    const fixture = TestBed.createComponent(MillInformationCardComponent);
    const mill = new Mill();
    mill.config.uuid = uuid;
    fixture.componentRef.setInput('mill', mill);
    return fixture.componentInstance;
  }

  function shown(component: MillInformationCardComponent) {
    return {
      brews: component.brewsCount(),
      weight: component.weightCount(),
      beans: component.beansCount(),
      lastUsed: component.lastUsed(),
      lastGrindSize: component.lastUsedGrindSizeForBrew(),
      lastBean: component.lastUsedBean(),
    };
  }

  beforeEach(() => {
    brews = new BrewStorageFake(stored);
    const beans = new Map(
      ['b1', 'b2', 'b3'].map((uuid) => [
        uuid,
        { name: { b1: 'Ethiopia', b2: 'Kenya' }[uuid] ?? uuid },
      ]),
    );

    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIBrewStorage, useValue: brews },
        { provide: BeanStore, useValue: { byUuid: signal(beans) } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: UISettingsStorage, useValue: {} },
        {
          provide: UIHelper,
          useValue: {
            toFixedIfNecessary: (value: number, digits: number) =>
              UIHelper.prototype.toFixedIfNecessary(value, digits),
          },
        },
        { provide: ModalController, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIMillStorage, useValue: {} },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        { provide: UIImage, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
  });

  it('shows count, weight, beans and the last use of a grinder with brews', () => {
    expect(shown(card('m1'))).toEqual({
      brews: 4,
      weight: 35.86,
      beans: 2,
      lastUsed: 300,
      lastGrindSize: '12',
      lastBean: 'Kenya',
    });
  });

  it('shows the grinder speed with the last grind size when the brew has one', () => {
    expect(shown(card('m4')).lastGrindSize).toBe('3 @ 80');
  });

  it('counts brews of older versions and shows a dash for a bean that is gone', () => {
    expect(shown(card('m3'))).toEqual({
      brews: 2,
      weight: 0,
      beans: 2,
      lastUsed: 5,
      lastGrindSize: '',
      lastBean: '-',
    });
  });

  it('shows dashes for a grinder without brews', () => {
    expect(shown(card('unused'))).toEqual({
      brews: 0,
      weight: 0,
      beans: 0,
      lastUsed: -1,
      lastGrindSize: '-',
      lastBean: '-',
    });
  });

  it('shows the same after other code sorted the brews in place', () => {
    UIBrewHelper.sortBrews(brews.getAllEntries());

    expect(shown(card('m1')).lastBean).toBe('Kenya');
    expect(shown(card('m1')).lastGrindSize).toBe('12');
  });

  it('goes through the brews once for all cards, without building brew instances', () => {
    const many = Array.from({ length: 3000 }, (_, i) =>
      storedBrew({ mill: `m${i % 3}`, bean: `b${i}`, grind_weight: 1 }, i),
    );
    brews.change(many);
    const read = spyOn(brews, 'getRawEntries').and.callThrough();
    const instances = spyOn(brews, 'getAllEntries').and.callThrough();

    const cards = ['m0', 'm1', 'm2'].map((uuid) => shown(card(uuid)));

    expect(cards.map((c) => c.beans)).toEqual([1000, 1000, 1000]);
    expect(cards.map((c) => c.lastUsed)).toEqual([2997, 2998, 2999]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(instances).not.toHaveBeenCalled();
  });

  it('follows the brews', () => {
    const component = card('m2');
    expect(component.brewsCount()).toBe(1);

    brews.change([...stored, storedBrew({ mill: 'm2', bean: 'b1' }, 950)]);

    expect(component.brewsCount()).toBe(2);
    expect(component.lastUsed()).toBe(950);
  });
});

describe('MillInformationCardComponent - actions on a stored grinder', () => {
  let entry: DeepReadonly<IMill>;
  let helper: jasmine.SpyObj<UIMillHelper>;
  let storage: jasmine.SpyObj<UIMillStorage>;
  let image: jasmine.SpyObj<UIImage>;

  function card(): MillInformationCardComponent {
    const fixture = TestBed.createComponent(MillInformationCardComponent);
    fixture.componentRef.setInput('mill', entry);
    return fixture.componentInstance;
  }

  beforeEach(() => {
    const mill = new Mill();
    mill.name = 'Hand grinder';
    mill.config.uuid = 'm1';
    mill.attachments = ['photo.jpg'];
    // Store entries are frozen in dev mode.
    entry = freezeInDev(JSON.parse(JSON.stringify(mill)) as IMill);
    helper = jasmine.createSpyObj<UIMillHelper>('UIMillHelper', [
      'editMill',
      'detailMill',
    ]);
    storage = jasmine.createSpyObj<UIMillStorage>('UIMillStorage', ['update']);
    storage.update.and.resolveTo(true);
    image = jasmine.createSpyObj<UIImage>('UIImage', ['viewPhotos']);
    const settings = new Settings();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIMillHelper, useValue: helper },
        { provide: UIMillStorage, useValue: storage },
        { provide: UIImage, useValue: image },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => settings,
            saveSettings: () => Promise.resolve(),
          },
        },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: BeanStore, useValue: { byUuid: signal(new Map()) } },
        { provide: UIBrewStorage, useValue: new BrewStorageFake([]) },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UIToast,
          useValue: jasmine.createSpyObj('UIToast', ['showInfoToast']),
        },
        {
          provide: UIHelper,
          useValue: { toFixedIfNecessary: (value: number) => value },
        },
        { provide: ModalController, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: DeleteCommands, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
      ],
    });
  });

  it('opens the details with the entry and edits a changeable copy', async () => {
    const component = card();

    await component.detail();
    await component.edit();

    expect(helper.detailMill.calls.allArgs()).toEqual([[entry]]);
    const edited = helper.editMill.calls.mostRecent().args[0];
    expect(edited).toBeInstanceOf(Mill);
    expect(edited).not.toBe(entry as unknown as Mill);
    expect(edited.name).toBe('Hand grinder');
    expect(Object.isFrozen(edited.attachments)).toBeFalse();
  });

  it('archives a copy and leaves the entry as it is', async () => {
    await card().archive();

    const saved = storage.update.calls.mostRecent().args[0] as Mill;
    expect(saved.finished).toBeTrue();
    expect(saved.config.uuid).toBe('m1');
    expect(entry.finished).toBeFalse();
  });

  it('shows the photos of a copy', async () => {
    const event = new Event('click');

    await card().showPhoto(event);

    const shown = image.viewPhotos.calls.mostRecent().args[0] as Mill;
    expect(shown).toBeInstanceOf(Mill);
    expect(shown.attachments).toEqual(['photo.jpg']);
  });

  it('offers in its menu what fits the grinder and runs the chosen action', async () => {
    const offered: string[][] = [];
    const pick = spyOn(ActionsPopoverComponent, 'pick').and.callFake(
      (_controller, options) => {
        offered.push(
          options.items
            .filter(
              (item): item is PopoverAction =>
                item.itemType === 'action' && item.visible !== false,
            )
            .map((item) => item.role),
        );
        return Promise.resolve(MILL_ACTION.EDIT);
      },
    );
    const component = card();

    await component.showMillActions(new Event('click'));

    expect(offered).toEqual([
      [
        MILL_ACTION.DETAIL,
        MILL_ACTION.EDIT,
        MILL_ACTION.SHOW_BREWS,
        MILL_ACTION.ARCHIVE,
        MILL_ACTION.PHOTO_GALLERY,
        MILL_ACTION.DELETE,
      ],
    ]);
    expect(helper.editMill.calls.count()).toBe(1);

    pick.and.resolveTo(undefined);
    await component.showMillActions(new Event('click'));
    expect(helper.editMill.calls.count()).toBe(1);
  });

  it('runs each action of the menu', async () => {
    const brews = TestBed.inject(UIBrewHelper) as unknown as {
      showAssociatedBrews: jasmine.Spy;
    };
    brews.showAssociatedBrews = jasmine.createSpy().and.resolveTo();
    const component = card();
    const del = spyOn(component, 'delete').and.resolveTo();

    for (const action of [
      MILL_ACTION.DETAIL,
      MILL_ACTION.EDIT,
      MILL_ACTION.ARCHIVE,
      MILL_ACTION.PHOTO_GALLERY,
      MILL_ACTION.SHOW_BREWS,
      MILL_ACTION.DELETE,
    ]) {
      await component.internalMillAction(action);
    }
    await component.show();
    await component.longPressEditMill(new Event('touchend'));

    expect(helper.detailMill.calls.count()).toBe(2);
    expect(helper.editMill.calls.count()).toBe(2);
    expect(storage.update.calls.count()).toBe(1);
    expect(image.viewPhotos.calls.count()).toBe(1);
    expect(brews.showAssociatedBrews.calls.allArgs()).toEqual([['m1', 'mill']]);
    expect(del.calls.count()).toBe(1);
  });

  it('renders its name as a heading and the photo column only with photos', () => {
    const fixture = TestBed.createComponent(MillInformationCardComponent);
    fixture.componentRef.setInput('mill', entry);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('async-image')).not.toBeNull();
    expect(
      element.querySelector('[role="heading"][aria-level="2"]')?.textContent,
    ).toBe('Hand grinder');

    fixture.componentRef.setInput(
      'mill',
      freezeInDev({ ...JSON.parse(JSON.stringify(entry)), attachments: [] }),
    );
    fixture.detectChanges();
    expect(element.querySelector('async-image')).toBeNull();
  });
});
