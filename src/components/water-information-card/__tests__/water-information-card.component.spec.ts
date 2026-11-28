import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Water } from '../../../classes/water/water';
import { WATER_ACTION } from '../../../enums/water/waterActions';
import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { IWater } from '../../../interfaces/water/iWater';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { UIWaterHelper } from '../../../services/uiWaterHelper';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../stores/brews/brew-usage.store';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import {
  ActionsPopoverComponent,
  PopoverAction,
} from '../../actions-popover/actions-popover.component';
import { WaterInformationCardComponent } from '../water-information-card.component';

function entry(fields: Partial<IWater>): DeepReadonly<IWater> {
  const water = new Water();
  Object.assign(water, fields);
  // Store entries are frozen in dev mode.
  return freezeInDev(JSON.parse(JSON.stringify(water)) as IWater);
}

function usage(brews: number, quantity: number): EquipmentUsage {
  return {
    brews,
    quantity,
    grindWeight: 0,
    beans: new Set(),
    lastBrew: {},
  };
}

describe('WaterInformationCardComponent', () => {
  const byWater = signal<ReadonlyMap<string, EquipmentUsage>>(new Map());
  let helper: jasmine.SpyObj<UIWaterHelper>;
  let storage: jasmine.SpyObj<UIWaterStorage>;
  let image: jasmine.SpyObj<UIImage>;
  let showInfoToast: jasmine.Spy;
  const tap = entry({
    name: 'Tap water',
    config: { uuid: 'w1' } as IWater['config'],
    attachments: ['photo.jpg'],
  });

  beforeEach(() => {
    byWater.set(new Map([['w1', usage(3, 1180.25)]]));
    helper = jasmine.createSpyObj<UIWaterHelper>('UIWaterHelper', [
      'editWater',
      'detailWater',
    ]);
    helper.editWater.and.resolveTo();
    helper.detailWater.and.resolveTo();
    storage = jasmine.createSpyObj<UIWaterStorage>('UIWaterStorage', [
      'update',
    ]);
    storage.update.and.resolveTo(true);
    image = jasmine.createSpyObj<UIImage>('UIImage', ['viewPhotos']);
    image.viewPhotos.and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: BrewUsageStore, useValue: { byWater } },
        { provide: UIWaterHelper, useValue: helper },
        { provide: UIWaterStorage, useValue: storage },
        { provide: UIImage, useValue: image },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        ...[ModalController, UIAlert, UIBrewHelper, UIBrewStorage, UILog].map(
          (provide) => ({ provide, useValue: {} }),
        ),
      ],
    });
  });

  function render(water: DeepReadonly<IWater>) {
    const fixture = TestBed.createComponent(WaterInformationCardComponent);
    fixture.componentRef.setInput('water', water);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      element: fixture.nativeElement as HTMLElement,
    };
  }

  const values = (element: HTMLElement) =>
    [...element.querySelectorAll('ion-text')].map((text) =>
      text.textContent?.trim(),
    );

  it('shows its name as a heading and what its brews add up to, following them', () => {
    const { fixture, element } = render(tap);

    expect(
      element.querySelector('[role="heading"][aria-level="2"]')?.textContent,
    ).toBe('Tap water');
    expect(values(element)).toEqual(['3', '1,180.25']);

    byWater.set(new Map());
    fixture.detectChanges();
    expect(values(element)).toEqual(['0', '0']);
  });

  it('shows a photo, the icon of a recipe, the picture of an empirical water or nothing', () => {
    const { fixture, element } = render(tap);
    const symbol = () => ({
      photo: element.querySelector('async-image') !== null,
      icon: element.querySelector<HTMLIonIconElement>(
        'ion-icon.full-sized-icon',
      )?.name,
      image: element.querySelector('img.empirical-water')?.getAttribute('src'),
    });
    expect(symbol()).toEqual({
      photo: true,
      icon: undefined,
      image: undefined,
    });

    fixture.componentRef.setInput(
      'water',
      entry({ type: WATER_TYPES.PURE_COFFEE_WATER }),
    );
    fixture.detectChanges();
    expect(symbol()).toEqual({
      photo: false,
      icon: 'beanconqueror-pure-coffee-water',
      image: undefined,
    });

    fixture.componentRef.setInput(
      'water',
      entry({ type: WATER_TYPES.EMPIRICAL_WATER_SPRING }),
    );
    fixture.detectChanges();
    expect(symbol()).toEqual({
      photo: false,
      icon: undefined,
      image: 'assets/img/empirical_water_spring.png',
    });

    fixture.componentRef.setInput('water', entry({}));
    fixture.detectChanges();
    expect(symbol()).toEqual({
      photo: false,
      icon: undefined,
      image: undefined,
    });
  });

  it('opens the details with the entry and edits a changeable copy', async () => {
    const { component } = render(tap);

    await component.show();
    await component.edit();

    expect(helper.detailWater.calls.allArgs()).toEqual([[tap]]);
    const edited = helper.editWater.calls.mostRecent().args[0];
    expect(edited).toBeInstanceOf(Water);
    expect(edited).not.toBe(tap as unknown as Water);
    expect(edited.name).toBe('Tap water');
    expect(Object.isFrozen(edited.attachments)).toBeFalse();
  });

  it('archives a copy and leaves the entry as it is', async () => {
    await render(tap).component.archive();

    const saved = storage.update.calls.mostRecent().args[0] as Water;
    expect(saved.finished).toBeTrue();
    expect(saved.config.uuid).toBe('w1');
    expect(tap.finished).toBeFalse();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_WATER_ARCHIVED_SUCCESSFULLY',
    );
  });

  it('shows the photos of a copy', async () => {
    const event = new Event('click');

    await render(tap).component.showPhoto(event);

    const shown = image.viewPhotos.calls.mostRecent().args[0] as Water;
    expect(shown).toBeInstanceOf(Water);
    expect(shown.attachments).toEqual(['photo.jpg']);
  });

  it('offers in its menu what fits the water and runs the chosen action', async () => {
    const offered: string[][] = [];
    let chosen: WATER_ACTION | undefined = WATER_ACTION.EDIT;
    spyOn(ActionsPopoverComponent, 'pick').and.callFake(
      (_controller, options) => {
        offered.push(
          options.items
            .filter(
              (item): item is PopoverAction =>
                item.itemType === 'action' && item.visible !== false,
            )
            .map((item) => item.role),
        );
        return Promise.resolve(chosen);
      },
    );
    const { component, fixture } = render(tap);

    await component.showActions(new Event('click'));
    fixture.componentRef.setInput(
      'water',
      entry({ finished: true, config: tap.config }),
    );
    chosen = undefined;
    await component.showActions(new Event('click'));

    expect(offered).toEqual([
      [
        WATER_ACTION.DETAIL,
        WATER_ACTION.EDIT,
        WATER_ACTION.ARCHIVE,
        WATER_ACTION.SHOW_BREWS,
        WATER_ACTION.PHOTO_GALLERY,
        WATER_ACTION.DELETE,
      ],
      [
        WATER_ACTION.DETAIL,
        WATER_ACTION.EDIT,
        WATER_ACTION.SHOW_BREWS,
        WATER_ACTION.DELETE,
      ],
    ]);
    expect(helper.editWater.calls.count()).toBe(1);
  });

  it('runs each action of the menu', async () => {
    const brews = TestBed.inject(UIBrewHelper) as unknown as {
      showAssociatedBrews: jasmine.Spy;
    };
    brews.showAssociatedBrews = jasmine.createSpy().and.resolveTo();
    const { component } = render(tap);
    const del = spyOn(component, 'delete').and.resolveTo();
    const pick = spyOn(ActionsPopoverComponent, 'pick');

    for (const action of [
      WATER_ACTION.DETAIL,
      WATER_ACTION.EDIT,
      WATER_ACTION.ARCHIVE,
      WATER_ACTION.PHOTO_GALLERY,
      WATER_ACTION.SHOW_BREWS,
      WATER_ACTION.DELETE,
      'unknown' as WATER_ACTION,
    ]) {
      pick.and.resolveTo(action);
      await component.showActions(new Event('click'));
    }
    await component.longPressEdit(new Event('touchend'));

    expect(helper.detailWater.calls.count()).toBe(1);
    expect(helper.editWater.calls.count()).toBe(2);
    expect(storage.update.calls.count()).toBe(1);
    expect(image.viewPhotos.calls.count()).toBe(1);
    expect(brews.showAssociatedBrews.calls.allArgs()).toEqual([
      ['w1', 'water'],
    ]);
    expect(del.calls.count()).toBe(1);
  });
});
