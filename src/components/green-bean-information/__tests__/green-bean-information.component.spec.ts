import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { RoastOpener } from '../../../app/roasting-section/roast/roast-opener';
import { GreenBean } from '../../../classes/green-bean/green-bean';
import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIGreenBeanHelper } from '../../../services/uiGreenBeanHelper';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { BeanStore, ingestBean } from '../../../stores/beans/bean.store';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import { DeleteCommands } from '../../../stores/delete-commands';
import { GreenBeanCommands } from '../../../stores/green-beans/green-bean-commands';
import { ingestGreenBean } from '../../../stores/green-beans/green-bean.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { itKnownWrong } from '../../../test-utils/known-wrong';
import {
  legacyGreenBeanEntry,
  legacyRoastedBeanEntry,
} from '../../../test-utils/legacy-bean-entries';
import {
  ActionsPopoverComponent,
  PopoverAction,
} from '../../actions-popover/actions-popover.component';
import { AsyncImageComponent } from '../../async-image/async-image.component';
import { GreenBeanInformationComponent } from '../green-bean-information.component';

function greenBean(fields: Partial<IGreenBean> = {}): DeepReadonly<IGreenBean> {
  const entry = new GreenBean();
  entry.config.uuid = 'brazil';
  entry.name = 'Brazil';
  Object.assign(entry, fields);
  return freezeInDev(JSON.parse(JSON.stringify(entry)) as IGreenBean);
}

/** Showing a photo needs the file system and plays no part here. */
@Component({ selector: 'async-image', template: '' })
class AsyncImageStubComponent {
  public readonly filePath = input<string>();
}

const roasted = (
  greenBeanUuid: string,
  weight: number,
  frozenGroupId = '',
) => ({
  frozenGroupId,
  bean_roast_information: {
    bean_uuid: greenBeanUuid,
    green_bean_weight: weight,
  },
});

describe('GreenBeanInformationComponent', () => {
  const beans = signal<readonly unknown[]>([]);
  let settings: Settings;
  let helper: Record<
    'detailGreenBean' | 'editGreenBean' | 'repeatGreenBean',
    jasmine.Spy
  >;
  let record: jasmine.Spy;
  let viewPhotos: jasmine.Spy;
  let archive: jasmine.Spy;
  let unarchive: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let resetFilters: jasmine.Spy;
  let pick: jasmine.Spy;

  beforeEach(() => {
    beans.set([
      roasted('brazil', 1000),
      roasted('other', 500),
      roasted('brazil', 250.5, 'bag'),
      roasted('brazil', 250.5, 'bag'),
    ]);
    settings = new Settings();
    helper = {
      detailGreenBean: jasmine.createSpy('detail').and.resolveTo(),
      editGreenBean: jasmine.createSpy('edit').and.resolveTo(),
      repeatGreenBean: jasmine.createSpy('repeat').and.resolveTo(),
    };
    record = jasmine.createSpy('record').and.resolveTo(true);
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    archive = jasmine.createSpy('archive').and.resolveTo(true);
    unarchive = jasmine.createSpy('unarchive').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    resetFilters = jasmine.createSpy('resetFilters').and.resolveTo(true);
    pick = spyOn(ActionsPopoverComponent, 'pick');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries: beans } },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({ ...settings, date_format: 'D.M.YY' }),
          },
        },
        { provide: SettingsCommands, useValue: { resetFilters } },
        { provide: UIGreenBeanHelper, useValue: helper },
        { provide: RoastOpener, useValue: { record } },
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: GreenBeanCommands, useValue: { archive, unarchive } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        ...[ModalController, DeleteCommands].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
    TestBed.overrideComponent(GreenBeanInformationComponent, {
      remove: { imports: [AsyncImageComponent] },
      add: { imports: [AsyncImageStubComponent] },
    });
  });

  function render(entry: DeepReadonly<IGreenBean>) {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_WEIGHT_ALREADY_USED:
        '{{gramUsed}}g of {{gramTotal}}g ({{leftOver}}g)',
    });
    translate.use('en');
    const fixture = TestBed.createComponent(GreenBeanInformationComponent);
    fixture.componentRef.setInput('greenBean', entry);
    fixture.detectChanges();
    return fixture;
  }

  const texts = (element: HTMLElement) =>
    [...element.querySelectorAll('ion-text')].map((text) =>
      text.textContent?.trim(),
    );

  it('shows the green bean with its roasts and follows the beans', () => {
    const fixture = render(
      greenBean({ date: '2026-01-30', cost: 45, weight: 5000 }),
    );
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[role="heading"]')?.textContent).toBe(
      'Brazil',
    );
    // The portions of one frozen bag count as one roast.
    expect(texts(element)).toEqual([
      '30.1.26',
      '45',
      '2',
      '1,501g of 5000g (3,499g)',
    ]);
    expect(element.querySelector('ngx-stars')).toBeNull();
    expect(element.querySelector('async-image')).toBeNull();

    beans.set([roasted('brazil', 30)]);
    fixture.detectChanges();
    expect(texts(element).slice(2)).toEqual(['1', '30g of 5000g (4,970g)']);
  });

  it('shows no date or cost as a dash, the stars of a rated one and its first photo', () => {
    const fixture = render(greenBean({ rating: 4, attachments: ['a.jpg'] }));
    const element = fixture.nativeElement as HTMLElement;

    expect(texts(element).slice(0, 2)).toEqual(['-', '-']);
    expect(element.querySelector('ngx-stars')).not.toBeNull();
    expect(element.querySelector('async-image')).not.toBeNull();
  });

  it('opens the details on a tap and the edit form on a long press', async () => {
    const entry = greenBean();
    const card = render(entry).componentInstance;

    await card.showGreenBean();
    await card.longPressEditBean(new Event('long-press'));

    // The forms work on copies of their own.
    expect(helper.detailGreenBean).toHaveBeenCalledOnceWith(entry);
    expect(helper.editGreenBean).toHaveBeenCalledOnceWith(entry);
  });

  it('offers archive and photos only where they apply and runs the chosen action', async () => {
    const card = render(
      greenBean({ attachments: ['a.jpg'] }),
    ).componentInstance;
    const offered = () =>
      (pick.calls.mostRecent().args[1] as { items: PopoverAction[] }).items
        .filter((item) => item.visible !== false)
        .map((item) => item.role);

    for (const action of [
      GREEN_BEAN_ACTION.DETAIL,
      GREEN_BEAN_ACTION.TRANSFER_ROAST,
      GREEN_BEAN_ACTION.REPEAT,
      GREEN_BEAN_ACTION.EDIT,
      GREEN_BEAN_ACTION.PHOTO_GALLERY,
    ]) {
      pick.and.resolveTo(action);
      await card.showBeanActions(new Event('click'));
    }
    expect(offered()).toEqual([
      'DETAIL',
      'TRANSFER_ROAST',
      'REPEAT',
      'EDIT',
      'BEANS_CONSUMED',
      'PHOTO_GALLERY',
      'DELETE',
    ]);
    expect(helper.detailGreenBean).toHaveBeenCalledTimes(1);
    expect(helper.editGreenBean).toHaveBeenCalledTimes(1);
    expect(helper.repeatGreenBean).toHaveBeenCalledOnceWith(card.greenBean());
    // The roast mask gets the stored green bean, the legacy photo view a copy it may change.
    expect(record).toHaveBeenCalledOnceWith(card.greenBean());
    for (const copy of [viewPhotos.calls.mostRecent().args[0]]) {
      expect(copy).toBeInstanceOf(GreenBean);
      expect((copy as GreenBean).attachments).toEqual(['a.jpg']);
      expect(Object.isFrozen((copy as GreenBean).attachments)).toBeFalse();
    }

    pick.and.resolveTo(undefined);
    await render(
      greenBean({ finished: true }),
    ).componentInstance.showBeanActions(new Event('click'));
    expect(offered()).toEqual([
      'DETAIL',
      'TRANSFER_ROAST',
      'REPEAT',
      'EDIT',
      'UNARCHIVE',
      'DELETE',
    ]);
  });

  it('opens the photos from the photo', async () => {
    const card = render(
      greenBean({ attachments: ['a.jpg'] }),
    ).componentInstance;

    await card.showPhoto(new Event('click'));

    expect(viewPhotos).toHaveBeenCalledTimes(1);
  });

  it('archives, then shows the toast and resets the bean filters', async () => {
    const card = render(greenBean()).componentInstance;
    pick.and.resolveTo(GREEN_BEAN_ACTION.BEANS_CONSUMED);

    await card.showBeanActions(new Event('click'));

    expect(archive).toHaveBeenCalledOnceWith('brazil');
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GREEN_BEAN_ARCHIVED_SUCCESSFULLY',
    );
    expect(resetFilters).toHaveBeenCalledTimes(1);
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('takes an archived green bean back, then shows the toast', async () => {
    const card = render(greenBean({ finished: true })).componentInstance;
    pick.and.resolveTo(GREEN_BEAN_ACTION.UNARCHIVE);

    await card.showBeanActions(new Event('click'));

    expect(unarchive).toHaveBeenCalledOnceWith('brazil');
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GREEN_BEAN_UNARCHIVED_SUCCESSFULLY',
    );
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('tells the user and shows no success when taking back was not saved', async () => {
    unarchive.and.resolveTo(false);
    spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);

    await render(greenBean({ finished: true })).componentInstance.unarchive();

    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('tells the user once and shows no success when archiving was not saved', async () => {
    archive.and.resolveTo(false);
    spyOn(StorageClass, 'getMessagesShown').and.returnValue(0);

    await render(greenBean()).componentInstance.beansConsumed();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(showInfoToast).not.toHaveBeenCalled();
    expect(resetFilters).not.toHaveBeenCalled();
  });

  describe('with older data', () => {
    let roasts = 0;
    /** A roast of `green` as the bean store reads it. */
    const stored = (
      greenWeight: unknown,
      fields: Record<string, unknown> = {},
    ) => {
      const entry = legacyRoastedBeanEntry('green-bean-0');
      entry.config.uuid = `roast-${++roasts}`;
      entry.bean_roast_information.green_bean_weight = greenWeight;
      Object.assign(entry, fields);
      return ingestBean(JSON.stringify(entry));
    };
    const legacyGreenBean = () =>
      freezeInDev(ingestGreenBean(JSON.stringify(legacyGreenBeanEntry())));

    it('reads the weight stored as text and a cost of null', () => {
      beans.set([stored(250)]);
      const element = render(legacyGreenBean()).nativeElement as HTMLElement;

      expect(texts(element).slice(1)).toEqual([
        '-',
        '1',
        '250g of 1000g (750g)',
      ]);
    });

    itKnownWrong(
      'adds up the green bean weights of roasts stored as text',
      'joins them as text',
      () => {
        beans.set([stored('300'), stored(100)]);
        const element = render(legacyGreenBean()).nativeElement as HTMLElement;

        expect(texts(element).slice(2)).toEqual(['2', '400g of 1000g (600g)']);
      },
    );

    it('counts the frozen portions of a roast once and the green weight of each', () => {
      beans.set([
        stored(92, { frozenGroupId: 'bag', weight: 78 }),
        stored(92, { frozenGroupId: 'bag', weight: 78 }),
        stored(46, { frozenGroupId: 'bag', weight: 39 }),
      ]);
      const element = render(legacyGreenBean()).nativeElement as HTMLElement;

      expect(texts(element).slice(2)).toEqual(['1', '230g of 1000g (770g)']);
    });

    // Freezing a bag used up without brews keeps it with 0 g and no group.
    it('counts the empty rest of a frozen bag not as a roast of its own', () => {
      const date = '2026-11-28T10:00:00.000Z';
      beans.set([
        stored(92, { frozenGroupId: 'bag', weight: 78, roastingDate: date }),
        stored(92, { frozenGroupId: 'bag', weight: 78, roastingDate: date }),
        stored(0, { weight: 0, roastingDate: date }),
      ]);
      const element = render(legacyGreenBean()).nativeElement as HTMLElement;

      expect(texts(element).slice(2, 3)).toEqual(['1']);
    });
  });
});
