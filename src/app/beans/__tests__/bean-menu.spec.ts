import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ActionSheetController, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { BeanShareComponent } from '../../../components/bean-share/bean-share.component';
import {
  ActionSheetComponent,
  ActionSheetOptions,
  SHEET_BACK,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import BEAN_TRACKING from '../../../data/tracking/beanTracking';
import QR_TRACKING from '../../../data/tracking/qrTracking';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { BeanMapper } from '../../../mapper/bean/beanMapper';
import { ServerCommunicationService } from '../../../services/serverCommunication/server-communication.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { BeanStore } from '../../../stores/beans/bean.store';
import { FakeStoreSource } from '../../../stores/core/__tests__/fake-store-source';
import { DeleteCommands, Deletion } from '../../../stores/delete-commands';
import { ChangeBackup } from '../../../stores/settings/change-backup';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanArchiveFlow } from '../bean-archive/bean-archive-flow';
import { BeanFreezeFlow } from '../bean-freeze/bean-freeze-flow';
import { BeanThawFlow } from '../bean-freeze/bean-thaw-flow';
import { BeanMenu } from '../bean-menu';
import { BeanRebuyFlow } from '../bean-rebuy/bean-rebuy-flow';

const NOW = Date.parse('2026-03-01T08:00:00.000Z');
const DAY = 86_400_000;

function storedBean(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

function storedBrew(bean: string, grams: number, daysAgo: number): object {
  const brew = new Brew();
  brew.bean = bean;
  brew.grind_weight = grams;
  brew.config.unix_timestamp = Math.floor((NOW - daysAgo * DAY) / 1000);
  return JSON.parse(JSON.stringify(brew)) as object;
}

type BrewPart = 'getBean' | 'getMill' | 'getPreparation';

/**
 * A brew as `getAllBrewsForThisBean` returns it, for the repeat action;
 * `archived` names a part of it that is archived.
 */
function activeBrew(at: number, best = false, archived?: BrewPart): Brew {
  const brew = new Brew();
  brew.config.unix_timestamp = at;
  brew.best_brew = best;
  for (const part of ['getBean', 'getMill', 'getPreparation'] as const) {
    brew[part] = () => ({ finished: part === archived }) as never;
  }
  return brew;
}

/** The bean collection, with the writes the card makes. */
class FakeBeanStorage extends FakeStoreSource {
  public update = jasmine
    .createSpy('update')
    .and.callFake(async (bean: Bean) => {
      this.change(
        this.entries.map((entry) =>
          (entry as IBean).config.uuid === bean.config.uuid
            ? (JSON.parse(JSON.stringify(bean)) as IBean)
            : entry,
        ),
      );
      return true;
    });
}

class FakeBrewStorage extends FakeStoreSource {
  public getAllEntries = jasmine.createSpy('getAllEntries').and.callFake(() =>
    this.entries.map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as never);
      return brew;
    }),
  );
}

/** Spies by name, to be handed in as a service. */
function spies(names: string[]): Record<string, jasmine.Spy> {
  return Object.fromEntries(
    names.map((name) => [name, jasmine.createSpy(name)]),
  );
}

describe('BeanMenu', () => {
  let beans: FakeBeanStorage;
  let beanWrites: jasmine.Spy;
  let brews: FakeBrewStorage;
  let commands: Record<string, jasmine.Spy>;
  let backup: Record<string, jasmine.Spy>;
  let analytics: Record<string, jasmine.Spy>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let settings: Settings;
  let storedSettings: ReturnType<typeof signal<Settings>>;
  let helper: Record<string, jasmine.Spy>;
  let archiveFlow: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let toast: Record<string, jasmine.Spy>;
  let brewHelper: Record<string, jasmine.Spy>;
  let modal: Record<string, jasmine.Spy>;
  let actionSheet: Record<string, jasmine.Spy>;
  let server: Record<string, jasmine.Spy>;
  let share: Record<string, jasmine.Spy>;
  let image: Record<string, jasmine.Spy>;
  let uiHelper: Record<string, jasmine.Spy>;
  let freezeFlow: Record<string, jasmine.Spy>;
  let thawFlow: Record<string, jasmine.Spy>;
  let rebuyFlow: Record<string, jasmine.Spy>;

  const alpha = storedBean('alpha', {
    name: 'Alpha',
    weight: 250,
    cost: 12.5,
    roastingDate: new Date(NOW - 10 * DAY).toISOString(),
    roast_range: 3,
    rating: 4,
    qr_code: 'qr',
    frozenId: 'F1',
    attachments: ['photo.jpg'],
    cupped_flavor: {
      custom_flavors: ['Honey'],
      predefined_flavors: { 1: true },
    },
  });

  beforeEach(async () => {
    // The card counts the age of a bean from now.
    spyOn(Date, 'now').and.returnValue(NOW);

    beans = new FakeBeanStorage();
    beanWrites = spyOn(beans, 'applyChanges').and.callThrough();
    brews = new FakeBrewStorage();
    settings = new Settings();
    for (const key of Object.keys(settings.bean_visible_list_view_parameters)) {
      settings.bean_visible_list_view_parameters[key] = true;
    }
    settings.freeze_coffee_beans = true;
    settings.best_brew = true;
    storedSettings = signal(settings);
    settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
      'saveSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(settings);
    settingsStorage.saveSettings.and.resolveTo(true);
    helper = spies([
      'getAllBrewsForThisBean',
      'detailBean',
      'showPacks',
      'cupBean',
      'generateQRCode',
      'editBean',
      'repeatBean',
    ]);
    helper.getAllBrewsForThisBean.and.returnValue([]);
    archiveFlow = spies(['archive', 'unarchive']);
    archiveFlow.archive.and.resolveTo(true);
    archiveFlow.unarchive.and.resolveTo(true);
    alert = spies([
      'showConfirm',
      'showConfirmOfTexts',
      'showLoadingSpinner',
      'hideLoadingSpinner',
      'showMessage',
      'withLoadingSpinner',
    ]);
    alert.withLoadingSpinner.and.callFake(
      async <T>(work: () => T | Promise<T>) => work(),
    );
    toast = spies(['showInfoToast']);
    commands = spies(['deleteBean', 'beanBrewCounts']);
    backup = spies(['backupBeforeChange']);
    commands.deleteBean.and.resolveTo('deleted');
    commands.beanBrewCounts.and.returnValue({ deleted: 1, kept: 0 });
    analytics = spies(['trackEvent']);
    brewHelper = spies(['showAssociatedBrews', 'repeatBrew']);
    modal = spies(['create']);
    actionSheet = spies(['create']);
    server = spies(['getBeanInformation']);
    share = spies(['shareBean']);
    image = spies(['viewPhotos']);
    uiHelper = spies(['toFixedIfNecessary', 'copyToClipboard']);
    freezeFlow = spies(['freeze']);
    freezeFlow.freeze.and.resolveTo(undefined);
    thawFlow = spies(['thaw']);
    rebuyFlow = spies(['rebuy']);
    thawFlow.thaw.and.resolveTo(undefined);
    uiHelper.toFixedIfNecessary.and.callFake((value: number, dp: number) =>
      UIHelper.prototype.toFixedIfNecessary(value, dp),
    );

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIBrewStorage, useValue: brews },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        { provide: UIBeanHelper, useValue: helper },
        { provide: BeanArchiveFlow, useValue: archiveFlow },
        { provide: UIAlert, useValue: alert },
        { provide: UIToast, useValue: toast },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: ModalController, useValue: modal },
        { provide: ActionSheetController, useValue: actionSheet },
        { provide: ServerCommunicationService, useValue: server },
        { provide: ShareService, useValue: share },
        { provide: UIImage, useValue: image },
        { provide: UIHelper, useValue: uiHelper },
        { provide: UIAnalytics, useValue: analytics },
        { provide: DeleteCommands, useValue: commands },
        { provide: ChangeBackup, useValue: backup },
        { provide: BeanFreezeFlow, useValue: freezeFlow },
        { provide: BeanThawFlow, useValue: thawFlow },
        { provide: BeanRebuyFlow, useValue: rebuyFlow },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      SHARE: 'Teilen',
      BEAN_SHEET_ROASTED: 'Geröstet am {{date}}',
      BEAN_CARD_PORTION: 'Portion {{number}}',
      BEAN_SHEET_THAWED_PORTION_SCREEN_READER:
        'Portion {{portionNumber}}, Gefrier-ID {{spelledFrozenId}}',
      BEAN_CARD_FROZEN_SINCE: 'seit {{date}}',
      BEAN_DATA_FROZEN_ID: 'Gefrier-ID',
      FROZEN_BEANS: 'Gefroren',
      BEAN_AGE: {
        DAYS_OLD_ONE: '{{count}} day old',
        DAYS_OLD_OTHER: '{{count}} days old',
      },
    });
    translate.use('en');
    await beans.load([alpha, storedBean('beta', { name: 'Beta' })]);
    await brews.load([
      storedBrew('alpha', 18, 3),
      storedBrew('beta', 30, 2),
      storedBrew('alpha', 18.5, 1),
    ]);
  });
  describe('actions', () => {
    let beanMenu: BeanMenu;
    let opened: ActionSheetOptions | undefined;
    let picked: string | undefined;
    let gone: jasmine.Spy;

    beforeEach(() => {
      beanMenu = TestBed.inject(BeanMenu);
      gone = jasmine.createSpy('gone');
      opened = undefined;
      picked = undefined;
      spyOn(ActionSheetComponent, 'pick').and.callFake(
        async (_modals, options) => {
          opened = options;
          return picked;
        },
      );
    });

    /** The sheet of the stored bean, and the entry picked carried out. */
    async function open(): Promise<void> {
      const role = await beanMenu.pick(alpha);
      await beanMenu.run(alpha, role, gone);
    }

    function choose(role: string | undefined) {
      picked = role;
    }

    /** The bean handed to legacy code by the last call of `spy`. */
    function handed(spy: jasmine.Spy): Bean {
      return spy.calls.mostRecent().args[0] as Bean;
    }

    it('give legacy code a changeable copy of the stored bean', async () => {
      choose(BEAN_ACTION.DETAIL);
      await open();

      const bean = handed(helper.detailBean);
      expect(bean).toBeInstanceOf(Bean);
      expect(bean.name).toBe('Alpha');
      expect(Object.isFrozen(bean)).toBeFalse();
      expect(bean).not.toBe(beans.entries[0] as never);
    });

    it('give legacy code a copy that shares nothing with the store', async () => {
      const stored = TestBed.inject(BeanStore).byUuid().get('alpha');
      choose(BEAN_ACTION.DETAIL);
      await open();

      const bean = handed(helper.detailBean);
      expect(bean).not.toBe(stored as never);
      expect(bean.config).not.toBe(stored.config);
      expect(bean.attachments).not.toBe(stored.attachments as never);
      expect(bean.cupped_flavor.custom_flavors).not.toBe(
        stored.cupped_flavor.custom_flavors as never,
      );
      // Legacy dialogs write into the copy at every depth.
      bean.config.uuid = 'changed';
      bean.attachments.push('second.jpg');
      bean.cupped_flavor.custom_flavors.push('Plum');
      expect(stored.config.uuid).toBe('alpha');
      expect(stored.attachments).toEqual(['photo.jpg']);
      expect(stored.cupped_flavor.custom_flavors).toEqual(['Honey']);
    });

    it('do nothing when the sheet is closed', async () => {
      choose(undefined);
      await open();

      const { getAllBrewsForThisBean, ...actions } = helper;
      expect(getAllBrewsForThisBean).toHaveBeenCalled();
      for (const spy of [
        ...Object.values(actions),
        ...Object.values(brewHelper),
        ...Object.values(share),
        ...Object.values(image),
        alert.showConfirm,
        uiHelper.copyToClipboard,
        beans.update,
        beanWrites,
        commands.deleteBean,
      ]) {
        expect(spy).not.toHaveBeenCalled();
      }
    });

    const A = BEAN_ACTION;

    /** The entries of the sheet as it is opened. */
    async function menu(): Promise<string[][]> {
      choose(undefined);
      await open();
      return opened
        .groups()
        .flatMap((group) =>
          group.actions.map((entry) => [
            entry.role,
            entry.translationKey,
            entry.icon,
            ...(entry.count === undefined ? [] : [entry.count]),
          ]),
        );
    }

    async function offered(): Promise<string[]> {
      return (await menu()).map(([role]) => role);
    }

    it('open the sheet of the stored bean with its name and roast day, in the groups of the rules and its brews written out', async () => {
      helper.getAllBrewsForThisBean.and.returnValue([activeBrew(1)]);

      await menu();

      expect(opened.title).toBe('Alpha');
      expect(opened.subtitle).toEqual(['Geröstet am 19.02.2026']);
      expect(opened.subtitleSaid).toBe('Geröstet am 19.02.2026');
      expect(opened.id).toBe('bean-actions');
      expect(
        opened
          .groups()
          .map((group) => group.actions.map((entry) => entry.role)),
      ).toEqual([
        [A.DETAIL, A.EDIT],
        [
          'BREW',
          A.REPEAT_LAST_OR_BEST_BREW,
          A.FREEZE,
          A.REPEAT,
          A.SHOW_BREWS,
          A.PHOTO_GALLERY,
          A.CUPPING,
          A.REFRESH_DATA_FROM_QR_CODE,
          'JOIN',
          'SHARE_CHOICE',
        ],
        [A.BEANS_CONSUMED, A.DELETE],
      ]);
      expect(await menu()).toContain([
        A.SHOW_BREWS,
        'BEAN_DETAIL_BREWS',
        'reorder-three-outline',
        '2',
      ]);
      expect(helper.getAllBrewsForThisBean.calls.argsFor(0)).toEqual(['alpha']);
    });

    it('write the roast day in the format of the settings, and leave it out without one', async () => {
      settings.date_format = 'YYYY-MM-DD';
      await menu();
      expect(opened.subtitle).toEqual(['Geröstet am 2026-02-19']);

      for (const roastingDate of ['', null, 'not a day']) {
        beans.change([storedBean('alpha', { ...alpha, roastingDate })]);
        await menu();
        expect(opened.subtitle).toBeUndefined();
      }
    });

    it('name a frozen bean by its portion, its frozen id or since when it is frozen', async () => {
      const frozenAt = '2026-02-20T10:00:00.000Z';
      const portion = (uuid: string, at: number) =>
        storedBean(uuid, {
          ...alpha,
          name: 'Gesha',
          weight: 60,
          frozenDate: frozenAt,
          frozenId: `id${at}`,
          frozenGroupId: 'bag',
          config: { ...alpha.config, uuid, unix_timestamp: at },
        });
      beans.change([alpha, portion('p1', 1), portion('p2', 2)]);
      const p2 = TestBed.inject(BeanStore).byUuid().get('p2');
      choose(undefined);

      await beanMenu.pick(p2, { portion: true });
      expect(opened.subtitle).toEqual(['Portion 2 · 60\u00a0g']);

      await beanMenu.pick(p2);
      expect(opened.subtitle).toEqual(['Gefroren · id2']);
      expect(opened.subtitleSaid).toBe('Gefroren, Gefrier-ID i d 2');

      settings.date_format = 'YYYY-MM-DD';
      beans.change([
        storedBean('old', {
          ...alpha,
          frozenDate: frozenAt,
          frozenId: '',
          config: { ...alpha.config },
        }),
      ]);
      await beanMenu.pick(TestBed.inject(BeanStore).byUuid().get('old'));
      expect(opened.subtitle).toEqual(['Gefroren · seit 2026-02-20']);
    });

    it('tell the thawed portions of a bag apart by number and frozen id', async () => {
      const portion = (uuid: string, at: number, frozenId: string) =>
        storedBean(uuid, {
          ...alpha,
          name: 'Gesha',
          roastingDate: '2026-02-19T10:00:00.000Z',
          frozenDate: '2026-02-20T10:00:00.000Z',
          unfrozenDate: '2026-02-25T10:00:00.000Z',
          frozenId,
          frozenGroupId: 'bag',
          config: { ...alpha.config, uuid, unix_timestamp: at },
        });
      const portions = [portion('p1', 1, 'A3F9K2'), portion('p2', 2, 'B8I2D4')];
      beans.change([alpha, ...portions]);
      choose(undefined);

      for (const options of [
        { portion: true },
        { portion: true, pack: true },
      ]) {
        await beanMenu.pick(portions[0], options);
        expect(opened.title).toBe('Portion 1 · A3F9K2');
        expect(opened.titleSaid).toBe('Portion 1, Gefrier-ID A 3 F 9 K 2');
        expect(opened.subtitle).toEqual(['Gesha']);
        await beanMenu.pick(portions[1], options);
        expect(opened.title).toBe('Portion 2 · B8I2D4');
      }
    });

    it('offer the favourite on a portion of a bag, which has no heart', async () => {
      choose(undefined);
      await beanMenu.pick(alpha, { portion: true });

      expect(
        opened.groups().flatMap((group) => group.actions.map((e) => e.role)),
      ).toContain(A.TOGGLE_FAVOURITE);
      await menu();
      expect(
        opened.groups().flatMap((group) => group.actions.map((e) => e.role)),
      ).not.toContain(A.TOGGLE_FAVOURITE);
    });

    it('share from a choice of its own, which carries out the way picked', async () => {
      const picks = ['SHARE_CHOICE', BEAN_ACTION.COPY_FROZEN_ID];
      (ActionSheetComponent.pick as jasmine.Spy).and.callFake(
        (_modals: unknown, options: ActionSheetOptions) => {
          opened = options;
          return Promise.resolve(picks.shift());
        },
      );

      await open();

      expect(opened.id).toBe('bean-share');
      expect(opened.title).toBe('Teilen');
      expect(opened.subtitle).toEqual(['Alpha']);
      expect(
        opened.groups().map((group) => group.actions.map((e) => e.role)),
      ).toEqual([
        [
          A.SHARE,
          A.SHARE_IMAGE,
          A.GENERATE_INTERNAL_SHARE_CODE,
          A.COPY_FROZEN_ID,
        ],
      ]);
      expect(uiHelper.copyToClipboard).toHaveBeenCalledWith('F1');
    });

    it('return from the choice to the sheet with "Back", which opens it again as it was', async () => {
      const sheets: ActionSheetOptions[] = [];
      const picks = ['SHARE_CHOICE', SHEET_BACK, A.SHARE_IMAGE];
      (ActionSheetComponent.pick as jasmine.Spy).and.callFake(
        (_modals: unknown, options: ActionSheetOptions) => {
          sheets.push(options);
          return Promise.resolve(picks.shift());
        },
      );

      expect(await beanMenu.pick(alpha, { inDetail: true })).toBe(
        A.SHARE_IMAGE,
      );

      expect(sheets.map((sheet) => [sheet.id, sheet.back])).toEqual([
        ['bean-actions', undefined],
        ['bean-share', true],
        ['bean-actions', undefined],
      ]);
      // The details edit in their head, also once the sheet is back.
      expect(
        sheets[2].groups().flatMap((group) => group.actions.map((e) => e.role)),
      ).not.toContain(A.EDIT);
    });

    it('share nothing when the choice is closed', async () => {
      const picks = ['SHARE_CHOICE', undefined];
      (ActionSheetComponent.pick as jasmine.Spy).and.callFake(() =>
        Promise.resolve(picks.shift()),
      );

      await open();

      expect(share.shareBean).not.toHaveBeenCalled();
      expect(uiHelper.copyToClipboard).not.toHaveBeenCalled();
      expect(helper.generateQRCode).not.toHaveBeenCalled();
    });

    it('offer no gallery for a bean without a photo', async () => {
      beans.change([storedBean('alpha', { ...alpha, attachments: [] })]);

      expect(await offered()).not.toContain(A.PHOTO_GALLERY);
    });

    for (const stored of [false, undefined]) {
      it(`offer no freezing when the setting is ${stored}`, async () => {
        settings.freeze_coffee_beans = stored;

        const visible = await offered();

        expect(visible).not.toContain(A.FREEZE);
        expect(visible).not.toContain(A.UNFREEZE);
      });
    }

    const repeatable: [string, BrewPart | undefined, boolean][] = [
      ['a brew with nothing archived', undefined, true],
      ['a brew with an archived bean', 'getBean', false],
      ['a brew with an archived grinder', 'getMill', false],
      ['a brew with an archived preparation', 'getPreparation', false],
    ];
    for (const [name, archived, expected] of repeatable) {
      it(`offer to repeat a brew: ${name}`, async () => {
        helper.getAllBrewsForThisBean.and.returnValue([
          activeBrew(1, false, archived),
        ]);

        expect((await offered()).includes(A.REPEAT_LAST_OR_BEST_BREW)).toBe(
          expected,
        );
      });
    }

    it('hide the repeat of a brew when the brew lookup fails', async () => {
      helper.getAllBrewsForThisBean.and.throwError('broken');

      expect(await offered()).not.toContain(A.REPEAT_LAST_OR_BEST_BREW);
      expect(opened).toBeDefined();
    });

    const frozen = { frozenDate: new Date(NOW - DAY).toISOString() };
    const delegated: [BEAN_ACTION, () => jasmine.Spy, Partial<IBean>?][] = [
      [BEAN_ACTION.REPEAT, () => rebuyFlow.rebuy],
      [BEAN_ACTION.EDIT, () => helper.editBean],
      [BEAN_ACTION.CUPPING, () => helper.cupBean],
      [BEAN_ACTION.PHOTO_GALLERY, () => image.viewPhotos],
      [BEAN_ACTION.SHARE, () => share.shareBean],
      [BEAN_ACTION.FREEZE, () => freezeFlow.freeze],
      [BEAN_ACTION.UNFREEZE, () => thawFlow.thaw, frozen],
      [BEAN_ACTION.GENERATE_INTERNAL_SHARE_CODE, () => helper.generateQRCode],
      [BEAN_ACTION.BEANS_CONSUMED, () => archiveFlow.archive],
      [BEAN_ACTION.UNARCHIVE, () => archiveFlow.unarchive, { finished: true }],
    ];
    for (const [action, spy, fields] of delegated) {
      it(`hand the bean on for ${action}`, async () => {
        beans.change([storedBean('alpha', { ...alpha, ...fields })]);
        choose(action);
        await open();

        expect(handed(spy()).config.uuid).toBe('alpha');
      });
    }

    it('hand the freezing the way to show its card', async () => {
      const show = jasmine.createSpy('show');
      choose(BEAN_ACTION.FREEZE);
      await beanMenu.run(alpha, BEAN_ACTION.FREEZE, gone, show);

      expect(freezeFlow.freeze.calls.mostRecent().args[1]).toBe(show);
      expect(gone).not.toHaveBeenCalled();
    });

    it('copy the frozen id and show the brews', async () => {
      choose(BEAN_ACTION.COPY_FROZEN_ID);
      await open();
      choose(BEAN_ACTION.SHOW_BREWS);
      await open();
      choose('UNKNOWN');
      await open();

      expect(uiHelper.copyToClipboard).toHaveBeenCalledWith('F1');
      expect(brewHelper.showAssociatedBrews).toHaveBeenCalledWith(
        'alpha',
        'bean',
      );
    });

    it('toggle the favourite with the same toasts and tracking', async () => {
      const stored = () => beans.entries[0] as IBean;
      const tracked = (): unknown[] =>
        analytics.trackEvent.calls.mostRecent().args;
      choose(BEAN_ACTION.TOGGLE_FAVOURITE);
      await open();

      expect(stored().favourite).toBeTrue();
      expect(stored().name).toBe('Alpha');
      expect(beanWrites).toHaveBeenCalledTimes(1);
      expect(toast.showInfoToast.calls.allArgs()).toEqual([
        ['TOAST_BEAN_FAVOURITE_ADDED'],
      ]);
      expect(tracked()).toEqual([
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.ADD_FAVOURITE,
      ]);

      await open();

      expect(stored().favourite).toBeFalse();
      expect(toast.showInfoToast.calls.mostRecent().args).toEqual([
        'TOAST_BEAN_FAVOURITE_REMOVED',
      ]);
      expect(tracked()).toEqual([
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.REMOVE_FAVOURITE,
      ]);
    });

    it('give all bags of a coffee one heart, from the sheet of a portion as well', async () => {
      const coffee = { packGroupId: 'coffee' };
      beans.change([
        storedBean('alpha', { ...alpha, ...coffee, frozenGroupId: 'bag' }),
        storedBean('p2', { ...coffee, frozenGroupId: 'bag' }),
        storedBean('beta', { ...coffee, favourite: true }),
        storedBean('old', { ...coffee, finished: true, favourite: true }),
      ]);
      choose(BEAN_ACTION.TOGGLE_FAVOURITE);

      const role = await beanMenu.pick(alpha, { portion: true });
      expect(
        opened
          .groups()
          .flatMap((group) => group.actions.map((entry) => entry.icon)),
      ).toContain('heart');

      // Full by another bag, so the tap takes it away.
      await beanMenu.run(alpha, role);
      const hearts = () =>
        (beans.entries as IBean[]).map((bean) => bean.favourite);
      expect(hearts()).toEqual([false, false, false, true]);
      await beanMenu.run(alpha, role);
      expect(hearts()).toEqual([true, true, true, true]);
      expect(beanWrites).toHaveBeenCalledTimes(2);
    });

    it('show the brews of all bags of a coffee', async () => {
      beans.change([
        storedBean('alpha', { ...alpha, packGroupId: 'coffee' }),
        storedBean('beta', { packGroupId: 'coffee', finished: true }),
        storedBean('else'),
      ]);
      await beanMenu.run(alpha, 'PACK_BREWS');

      expect(brewHelper.showAssociatedBrews).toHaveBeenCalledOnceWith(
        ['alpha', 'beta'],
        'bean',
      );
    });

    it('lets an archived or taken back bean leave the list only once it is stored', async () => {
      beans.change([storedBean('alpha', { ...alpha, finished: true })]);
      choose(BEAN_ACTION.UNARCHIVE);
      await open();
      expect(gone).toHaveBeenCalledTimes(1);

      archiveFlow.unarchive.and.resolveTo(false);
      archiveFlow.archive.and.resolveTo(false);
      gone.calls.reset();
      await open();
      beans.change([storedBean('alpha', alpha)]);
      choose(BEAN_ACTION.BEANS_CONSUMED);
      await open();

      expect(archiveFlow.archive).toHaveBeenCalledTimes(1);
      expect(gone).not.toHaveBeenCalled();
    });

    it('say so when the favourite was not stored', async () => {
      beanWrites.and.resolveTo({ saved: false, added: [] });
      choose(BEAN_ACTION.TOGGLE_FAVOURITE);
      await open();

      expect(toast.showInfoToast).not.toHaveBeenCalled();
      expect(alert.showMessage).toHaveBeenCalledTimes(1);
      expect(gone).not.toHaveBeenCalled();
    });

    it('show the card of what was thawed, and keep the focus when nothing was', async () => {
      const show = jasmine.createSpy('show');
      beans.change([storedBean('alpha', { ...alpha, ...frozen })]);
      await beanMenu.run(alpha, BEAN_ACTION.UNFREEZE, gone, show);
      expect(show).not.toHaveBeenCalled();

      thawFlow.thaw.and.resolveTo('part');
      await beanMenu.run(alpha, BEAN_ACTION.UNFREEZE, gone, show);

      expect(show).toHaveBeenCalledOnceWith('part');
      expect(gone).not.toHaveBeenCalled();
    });

    describe('delete the bean and its brews', () => {
      /** What happened, in order. */
      let steps: string[];
      let sheet: jasmine.Spy;

      beforeEach(() => {
        steps = [];
        const step = (name: string, spy: jasmine.Spy, result?: unknown) =>
          spy.and.callFake(() => {
            steps.push(name);
            return result;
          });
        // Like the real one: the spinner is hidden when the work has ended,
        // also by an error.
        alert.withLoadingSpinner.and.callFake(
          async <T>(work: () => T | Promise<T>) => {
            steps.push('spinner shown');
            try {
              return await work();
            } finally {
              steps.push('spinner hidden');
            }
          },
        );
        analytics.trackEvent.and.callFake((_title: string, action: string) => {
          if (action === BEAN_TRACKING.ACTIONS.DELETE) {
            steps.push('tracked');
          }
        });
        step('toast', toast.showInfoToast);
        step('message', alert.showMessage, Promise.resolve());
        gone.and.callFake(() => steps.push('gone'));
        alert.showConfirm.and.resolveTo('YES');
        sheet = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('delete');
        step('backup', backup.backupBeforeChange, Promise.resolve(true));
        choose(BEAN_ACTION.DELETE);
      });

      function command(result: Promise<Deletion>) {
        commands.deleteBean.and.callFake(() => {
          steps.push('command');
          return result;
        });
      }

      it('asks a bean with brews in the delete sheet, which may archive it instead', async () => {
        sheet.and.resolveTo(undefined);
        await open();

        expect(commands.beanBrewCounts).toHaveBeenCalledOnceWith(
          'bean',
          'alpha',
        );
        expect(sheet).toHaveBeenCalledOnceWith(
          modal as never,
          TestBed.inject(TranslateService),
          false,
          {
            brews: 1,
            titlePlural: 'BEAN_DELETE_SHEET_TITLE',
            textPlural: 'BEAN_DELETE_SHEET_TEXT',
            deletePlural: 'BEAN_DELETE_SHEET_DELETE',
            params: { name: 'Alpha', kept: '' },
            archived: false,
          },
        );
        expect(alert.showConfirm).not.toHaveBeenCalled();
        expect(alert.showConfirmOfTexts).not.toHaveBeenCalled();
        expect(backup.backupBeforeChange).not.toHaveBeenCalled();
        expect(commands.deleteBean).not.toHaveBeenCalled();
        expect(steps).toEqual([]);
      });

      it('names the brews that keep their other beans in the sheet', async () => {
        TestBed.inject(TranslateService).setTranslation(
          'en',
          {
            DELETE_BEAN_KEEPS_BREWS_OTHER:
              '{{count}} brews keep their other beans.',
          },
          true,
        );
        commands.beanBrewCounts.and.returnValue({ deleted: 1, kept: 2 });
        sheet.and.resolveTo(undefined);
        await open();

        expect(sheet.calls.mostRecent().args[3]).toEqual(
          jasmine.objectContaining({
            brews: 1,
            params: {
              name: 'Alpha',
              kept: ' 2 brews keep their other beans.',
            },
          }),
        );
      });

      it('offers no archiving for a bean in the archive', async () => {
        beans.change([storedBean('alpha', { ...alpha, finished: true })]);
        sheet.and.resolveTo(undefined);
        await open();

        expect(sheet.calls.mostRecent().args[3]).toEqual(
          jasmine.objectContaining({ archived: true }),
        );
      });

      it('archives instead when the sheet says so, and deletes nothing', async () => {
        sheet.and.resolveTo('archive');
        await open();

        expect(handed(archiveFlow.archive).config.uuid).toBe('alpha');
        expect(gone).toHaveBeenCalledTimes(1);
        expect(backup.backupBeforeChange).not.toHaveBeenCalled();
        expect(commands.deleteBean).not.toHaveBeenCalled();
      });

      it('deletes nothing when the backup failed', async () => {
        backup.backupBeforeChange.and.callFake(() => {
          steps.push('backup');
          return Promise.resolve(false);
        });
        await open();

        expect(commands.deleteBean).not.toHaveBeenCalled();
        expect(steps).toEqual([
          'spinner shown',
          'backup',
          'spinner hidden',
          'message',
        ]);
        expect(alert.showMessage).toHaveBeenCalledOnceWith(
          'DELETE_BACKUP_FAILED',
          'CARE',
          undefined,
          true,
        );
        expect(gone).not.toHaveBeenCalled();
      });

      it('asks a bean without brews by name and backs nothing up', async () => {
        commands.beanBrewCounts.and.returnValue({ deleted: 0, kept: 0 });
        command(Promise.resolve('deleted'));
        await open();

        expect(sheet).not.toHaveBeenCalled();
        expect(alert.showConfirm).toHaveBeenCalledOnceWith(
          'DELETE_NAMED_QUESTION',
          'SURE_QUESTION',
          true,
          { name: 'Alpha' },
        );
        expect(backup.backupBeforeChange).not.toHaveBeenCalled();
        expect(commands.deleteBean).toHaveBeenCalledOnceWith('alpha');
      });

      it('not without a yes to the question by name', async () => {
        commands.beanBrewCounts.and.returnValue({ deleted: 0, kept: 0 });
        alert.showConfirm.and.resolveTo('NO');
        await open();

        expect(commands.deleteBean).not.toHaveBeenCalled();
        expect(steps).toEqual([]);
      });

      it('with a toast, and the bean gone from the list once it is done', async () => {
        command(Promise.resolve('deleted'));
        await open();

        expect(commands.deleteBean).toHaveBeenCalledOnceWith('alpha');
        expect(steps).toEqual([
          'spinner shown',
          'backup',
          'tracked',
          'command',
          'toast',
          'gone',
          'spinner hidden',
        ]);
        expect(alert.withLoadingSpinner.calls.mostRecent().args[1]).toBe(
          'PLEASE_WAIT_DO_NOT_CLOSE_APP',
        );
        expect(toast.showInfoToast).toHaveBeenCalledOnceWith(
          'TOAST_BEAN_DELETED_SUCCESSFULLY',
        );
        expect(alert.showMessage).not.toHaveBeenCalled();
      });

      it('with one message and nothing else when it failed', async () => {
        command(Promise.resolve('failed'));
        await open();

        expect(steps).toEqual([
          'spinner shown',
          'backup',
          'tracked',
          'command',
          'spinner hidden',
          'message',
        ]);
        expect(alert.showMessage).toHaveBeenCalledOnceWith(
          'ERROR_OCCURED',
          'CARE',
          undefined,
          true,
        );
        expect(toast.showInfoToast).not.toHaveBeenCalled();
      });

      it('with no message of its own when the user was told about the failure', async () => {
        command(Promise.resolve('reported'));
        await open();

        expect(steps).toEqual([
          'spinner shown',
          'backup',
          'tracked',
          'command',
          'spinner hidden',
        ]);
        expect(alert.showMessage).not.toHaveBeenCalled();
        expect(toast.showInfoToast).not.toHaveBeenCalled();
      });

      it('hides the spinner when deleting throws', async () => {
        command(Promise.reject(new Error('unexpected')));

        await expectAsync(open()).toBeRejected();

        expect(steps).toEqual([
          'spinner shown',
          'backup',
          'tracked',
          'command',
          'spinner hidden',
        ]);
        expect(toast.showInfoToast).not.toHaveBeenCalled();
      });
    });

    describe('repeat the last or the best brew', () => {
      const last = activeBrew(300);
      const best = activeBrew(100, true);

      beforeEach(() => choose(BEAN_ACTION.REPEAT_LAST_OR_BEST_BREW));

      interface Sheet {
        header: string;
        buttons: { text: string; handler: () => Promise<void> }[];
      }
      let present: jasmine.Spy;

      /** Opens the sheet and takes its first, then its second button. */
      async function chooseBothInTurn(): Promise<Sheet> {
        let sheet: Sheet;
        present = jasmine.createSpy('present').and.resolveTo();
        actionSheet.create.and.callFake(async (options: Sheet) => {
          sheet = options;
          return { present } as never;
        });

        await open();
        await sheet.buttons[0].handler();
        await sheet.buttons[1].handler();
        return sheet;
      }

      it('ask which one when there is a best brew', async () => {
        helper.getAllBrewsForThisBean.and.returnValue([best, last]);

        const sheet = await chooseBothInTurn();

        expect(present).toHaveBeenCalledTimes(1);
        expect(sheet.header).toBe('CHOOSE');
        expect(sheet.buttons.map((button) => button.text)).toEqual([
          'REPEAT_LAST_BREW',
          'REPEAT_BEST_BREW',
        ]);
        expect(brewHelper.repeatBrew.calls.allArgs()).toEqual([[last], [best]]);
      });

      it('repeat the last one without a best brew', async () => {
        helper.getAllBrewsForThisBean.and.returnValue([activeBrew(1), last]);

        await open();

        expect(brewHelper.repeatBrew).toHaveBeenCalledOnceWith(last);
        // Once for the menu, once for the repeat.
        expect(helper.getAllBrewsForThisBean.calls.allArgs()).toEqual([
          ['alpha'],
          ['alpha'],
        ]);
      });

      it('do nothing without brews', async () => {
        await open();

        expect(brewHelper.repeatBrew).not.toHaveBeenCalled();
      });

      it('repeat the last one when best brews are switched off', async () => {
        settings.best_brew = false;
        helper.getAllBrewsForThisBean.and.returnValue([best, last]);

        await open();

        expect(actionSheet.create).not.toHaveBeenCalled();
        expect(brewHelper.repeatBrew).toHaveBeenCalledOnceWith(last);
      });

      it('take the latest of several best brews, even as the last brew', async () => {
        const latestBest = activeBrew(400, true);
        helper.getAllBrewsForThisBean.and.returnValue([best, latestBest, last]);

        await chooseBothInTurn();

        expect(brewHelper.repeatBrew.calls.allArgs()).toEqual([
          [latestBest],
          [latestBest],
        ]);
      });

      it('leave out a best brew with an archived part', async () => {
        helper.getAllBrewsForThisBean.and.returnValue([
          activeBrew(500, true, 'getMill'),
          last,
        ]);

        await open();

        expect(actionSheet.create).not.toHaveBeenCalled();
        expect(brewHelper.repeatBrew).toHaveBeenCalledOnceWith(last);
      });

      it('do nothing when every brew has an archived part', async () => {
        helper.getAllBrewsForThisBean.and.returnValue([
          activeBrew(500, true, 'getPreparation'),
        ]);

        await open();

        expect(actionSheet.create).not.toHaveBeenCalled();
        expect(brewHelper.repeatBrew).not.toHaveBeenCalled();
      });

      it('pass on the error of a brew lookup that fails after the menu', async () => {
        let lookups = 0;
        helper.getAllBrewsForThisBean.and.callFake(() => {
          if (lookups++ > 0) {
            throw new Error('broken');
          }
          return [last];
        });

        await expectAsync(open()).toBeRejectedWithError('broken');
      });
    });

    describe('refresh from the QR code', () => {
      beforeEach(() => choose(BEAN_ACTION.REFRESH_DATA_FROM_QR_CODE));

      it('only after asking', async () => {
        alert.showConfirm.and.resolveTo('NO');

        await open();

        expect(server.getBeanInformation).not.toHaveBeenCalled();
      });

      it("keeps the uuid and the user's own entries", async () => {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: true,
          bean: { error: null },
        });
        const fromServer = new Bean();
        fromServer.name = 'From server';
        spyOn(BeanMapper.prototype, 'mapServerToClientBean').and.resolveTo(
          fromServer,
        );

        await open();

        expect((beans.entries[0] as IBean).name).toBe('From server');
        expect((beans.entries[0] as IBean).config.uuid).toBe('alpha');
        expect((beans.entries[0] as IBean).rating).toBe(4);
        expect((beans.entries[0] as IBean).weight).toBe(250);
        expect((beans.entries[0] as IBean).attachments).toEqual(['photo.jpg']);
        expect((beans.entries[0] as IBean).frozenId).toBe('F1');
        expect(alert.showLoadingSpinner).toHaveBeenCalledOnceWith('WAIT.BEAN');
        expect(alert.showMessage).not.toHaveBeenCalled();
      });

      it('reports an error of the server', async () => {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: true,
          bean: { error: 'gone' },
        });

        await open();

        expect(alert.showMessage).toHaveBeenCalled();
      });

      it('reports a failed request', async () => {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: false,
          reason: 'offline',
        });

        await open();

        expect(alert.showMessage).toHaveBeenCalled();
        expect(beanWrites).not.toHaveBeenCalled();
      });

      /** The roaster's answer, as the mapper makes a bean of it. */
      function serverSends(name: string): void {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: true,
          bean: { error: null },
        });
        const fromServer = new Bean();
        fromServer.name = name;
        fromServer.roaster = 'Roastery';
        fromServer.qr_code = 'qr';
        spyOn(BeanMapper.prototype, 'mapServerToClientBean').and.resolveTo(
          fromServer,
        );
      }

      it("overwrites only the roaster's data and keeps what the user added", async () => {
        beans.change([
          storedBean('alpha', {
            ...alpha,
            favourite: true,
            finished: true,
            frozenDate: '2026-02-01T10:00:00.000Z',
            unfrozenDate: '2026-02-20T10:00:00.000Z',
            frozenGroupId: 'group-1',
            frozenNote: 'Top drawer',
            internal_share_code: 'INTERNAL-1',
            bean_roast_information: {
              ...new Bean().bean_roast_information,
              bean_uuid: 'green',
            },
            config: { ...alpha.config, unix_timestamp: 1700000000 },
          }),
        ]);
        serverSends('From server');

        await open();

        const refreshed = beans.entries[0] as IBean;
        expect(refreshed.name).toBe('From server');
        expect(refreshed.rating).toBe(4);
        expect(refreshed.favourite).toBeTrue();
        expect(refreshed.finished).toBeTrue();
        expect(refreshed.frozenId).toBe('F1');
        expect(refreshed.frozenDate).toBe('2026-02-01T10:00:00.000Z');
        expect(refreshed.unfrozenDate).toBe('2026-02-20T10:00:00.000Z');
        expect(refreshed.frozenGroupId).toBe('group-1');
        expect(refreshed.frozenNote).toBe('Top drawer');
        expect(refreshed.attachments).toEqual(['photo.jpg']);
        expect(refreshed.bean_roast_information.bean_uuid).toBe('green');
        expect(refreshed.internal_share_code).toBe('INTERNAL-1');
        expect(refreshed.config.unix_timestamp).toBe(1700000000);
      });

      it('reports a failed save and leaves the stored bean as it was', async () => {
        serverSends('From server');
        beanWrites.and.resolveTo({ saved: false, added: [] });

        await open();

        expect((beans.entries[0] as IBean).name).toBe('Alpha');
        expect(alert.showMessage).toHaveBeenCalled();
        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(analytics.trackEvent).not.toHaveBeenCalledWith(
          QR_TRACKING.TITLE,
          QR_TRACKING.ACTIONS.REFRESH_SUCCESSFULLY,
        );
      });

      it('reports an answer it cannot read and keeps the bean', async () => {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: true,
          bean: { error: null },
        });
        spyOn(BeanMapper.prototype, 'mapServerToClientBean').and.resolveTo(
          null,
        );

        await open();

        expect(alert.showMessage).toHaveBeenCalled();
        expect(beanWrites).not.toHaveBeenCalled();
        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(analytics.trackEvent).not.toHaveBeenCalledWith(
          QR_TRACKING.TITLE,
          QR_TRACKING.ACTIONS.REFRESH_SUCCESSFULLY,
        );
      });

      it('reports success only once the bean is saved', async () => {
        alert.showConfirm.and.resolveTo('YES');
        server.getBeanInformation.and.resolveTo({
          ok: true,
          bean: { error: null },
        });
        spyOn(BeanMapper.prototype, 'mapServerToClientBean').and.resolveTo(
          new Bean(),
        );
        beanWrites.and.rejectWith(new Error('storage full'));

        await open();

        expect(alert.showMessage).toHaveBeenCalled();
        expect(toast.showInfoToast).not.toHaveBeenCalled();
        expect(analytics.trackEvent).not.toHaveBeenCalledWith(
          QR_TRACKING.TITLE,
          QR_TRACKING.ACTIONS.REFRESH_SUCCESSFULLY,
        );
      });
    });

    it('share the stored bean as a picture in its own dialog', async () => {
      const share = spyOn(BeanShareComponent, 'open').and.resolveTo();
      choose(BEAN_ACTION.SHARE_IMAGE);

      await open();

      expect(analytics.trackEvent).toHaveBeenCalledWith(
        BEAN_TRACKING.TITLE,
        BEAN_TRACKING.ACTIONS.SHARE_IMAGE,
      );
      const [, bean, usage] = share.calls.mostRecent().args;
      expect(bean).toBe(TestBed.inject(BeanStore).byUuid().get('alpha'));
      expect(usage.brews).toBe(2);
    });

    describe('for bags of one coffee', () => {
      const bags = ['alpha', 'beta', 'gamma'].map((uuid) =>
        storedBean(uuid, { name: 'Kiambu', packGroupId: 'kiambu' }),
      );
      const groups = () =>
        beans.entries.map((bean) => (bean as IBean).packGroupId);
      const roles = () =>
        opened
          .groups()
          .flatMap((group) => group.actions.map(({ role }) => role));
      let shown: jasmine.Spy;
      let undone: jasmine.Spy;

      beforeEach(async () => {
        toast.showUndoToast = jasmine.createSpy('showUndoToast');
        toast.showUndoToast.and.resolveTo(false);
        toast.announceUndone = jasmine.createSpy('announceUndone');
        shown = jasmine.createSpy('show');
        undone = jasmine.createSpy('undone');
        await beans.load(bags);
      });
      const run = (role: 'TAKE_OUT' | 'SEPARATE') =>
        beanMenu.run(bags[0], role, gone, shown, undone);

      it('offer to take a bag off its card only while others are on it', async () => {
        await beanMenu.pick(bags[0]);
        expect(roles()).toContain('TAKE_OUT');

        beans.change([bags[0]]);
        await beanMenu.pick(bags[0]);
        expect(roles()).not.toContain('TAKE_OUT');
      });

      it('offer to join another bag in the place of that, but not for one of a split bag or roasted by the user', async () => {
        await beanMenu.pick(bags[0]);
        expect(roles()).not.toContain('JOIN');

        const alone = { ...bags[0], packGroupId: '' };
        const other = { ...bags[1], packGroupId: '' };
        beans.change([alone, other]);
        await beanMenu.pick(alone);
        expect(roles()).toContain('JOIN');
        expect(roles().indexOf('SHARE_CHOICE')).toBe(
          roles().indexOf('JOIN') + 1,
        );
        await beanMenu.pick(alone, { portion: true });
        expect(roles()).not.toContain('JOIN');

        const split = [alone, other].map((bean) => ({
          ...bean,
          frozenGroupId: 'split',
        }));
        beans.change([...split, storedBean('apart')]);
        await beanMenu.pick(split[0], { inDetail: true });
        expect(roles()).not.toContain('JOIN');

        beans.change([
          { ...alone, bean_roast_information: { bean_uuid: 'green' } },
          other,
        ]);
        await beanMenu.pick(alone);
        expect(roles()).not.toContain('JOIN');

        beans.change([alone]);
        await beanMenu.pick(alone);
        expect(roles()).not.toContain('JOIN');
      });

      it('offer to join a further bag for the card of several', async () => {
        beans.change([...bags, storedBean('other', { name: 'Huila' })]);
        await beanMenu.pickPacks(bags[0]);
        expect(roles()).toEqual([
          'PACKS',
          BEAN_ACTION.REPEAT,
          'JOIN',
          'SEPARATE',
        ]);
      });

      it('join what was ticked with one save, show it, and take it back with Undo', async () => {
        const alone = bags.map((bag) => ({ ...bag, packGroupId: '' }));
        beans.change(alone);
        beanWrites.calls.reset();
        modal.create.and.resolveTo({
          present: () => Promise.resolve(),
          onWillDismiss: () =>
            Promise.resolve({
              data: { uuids: ['alpha', 'gamma'], leftOut: [] },
            }),
          querySelector: () => null,
        });
        toast.showUndoToast.and.resolveTo(true);

        await beanMenu.run(alone[0], 'JOIN', gone, shown, undone);

        expect(shown).toHaveBeenCalledOnceWith('alpha');
        expect(toast.showUndoToast.calls.mostRecent().args).toEqual([
          'BEAN_PACK_JOINED_OTHER',
          { count: '2' },
        ]);
        await new Promise((done) => setTimeout(done));
        expect(beanWrites.calls.count()).toBe(2);
        expect(groups()).toEqual(['', '', '']);
        expect(undone).toHaveBeenCalledTimes(1);
      });

      it('lead to the page of all of them, and a bean alone to none', async () => {
        await beanMenu.run(bags[0], 'PACKS', gone, shown, undone);
        expect(helper.showPacks).toHaveBeenCalledOnceWith('kiambu', beanMenu, {
          show: shown,
          undone,
        });

        beans.change([bags[0]]);
        await beanMenu.run(bags[0], 'PACKS');
        expect(helper.showPacks).toHaveBeenCalledTimes(1);
      });

      it('name the sheet of one bag as its row, the bean below it', async () => {
        TestBed.inject(TranslateService).setTranslation(
          'en',
          {
            BEAN_PACK_ROASTED: 'Geröstet {{date}}',
            BEAN_CARD_NO_ROAST_DATE: 'ohne Röstdatum',
            PREPARATION_LIST_DATE: 'D.M.',
            PREPARATION_LIST_DATE_YEAR: 'D.M.YYYY',
          },
          true,
        );
        const dated = { ...bags[0], roastingDate: '2026-02-19T10:00:00.000Z' };
        beans.change([dated, { ...bags[1], roastingDate: '' }, bags[2]]);

        await beanMenu.pick(dated, { pack: true });
        expect(opened.title).toMatch(/^Geröstet 19\.2\./);
        expect(opened.subtitle).toEqual(['Kiambu']);
        expect(opened.subtitleSaid).toBe('Kiambu');

        await beanMenu.pick(bags[1], { pack: true });
        expect(opened.title).toBe('ohne Röstdatum');
      });

      it('offer the way to all, buying again and separating for the card, and on their page without the way', async () => {
        choose('SEPARATE');

        expect(await beanMenu.pickPacks(bags[0])).toBe('SEPARATE');

        expect(opened.title).toBe('Kiambu');
        expect(roles()).toEqual(['PACKS', BEAN_ACTION.REPEAT, 'SEPARATE']);

        choose(undefined);
        await beanMenu.pickPacks(bags[0], { inDetail: true });
        expect(roles()).toEqual([BEAN_ACTION.REPEAT, 'SEPARATE']);
        await beanMenu.pickPacks(bags[0], { inDetail: true, grouped: false });
        expect(roles()).toEqual([BEAN_ACTION.REPEAT]);
      });

      it('take one bag off, show it, and put it back with Undo', async () => {
        toast.showUndoToast.and.resolveTo(true);

        await run('TAKE_OUT');
        expect(shown).toHaveBeenCalledOnceWith('alpha');
        expect(toast.showUndoToast.calls.mostRecent().args).toEqual([
          'BEAN_PACK_TAKEN_OUT',
          {},
        ]);
        await new Promise((done) => setTimeout(done));

        expect(beanWrites.calls.count()).toBe(2);
        expect(groups()).toEqual(['kiambu', 'kiambu', 'kiambu']);
        expect(toast.announceUndone).toHaveBeenCalledTimes(1);
        expect(undone).toHaveBeenCalledTimes(1);
      });

      it('separate all of them with one save', async () => {
        await run('SEPARATE');

        expect(groups()).toEqual(['', '', '']);
        expect(beanWrites.calls.count()).toBe(1);
        expect(toast.showUndoToast.calls.mostRecent().args).toEqual([
          'BEAN_PACK_SEPARATED_OTHER',
          { count: '3' },
        ]);
      });

      it('report what could not be saved and change nothing', async () => {
        beans.failSaves = true;

        await run('TAKE_OUT');

        expect(alert.showMessage).toHaveBeenCalled();
        expect(groups()).toEqual(['kiambu', 'kiambu', 'kiambu']);
        expect(shown).not.toHaveBeenCalled();
        expect(toast.showUndoToast).not.toHaveBeenCalled();
      });
    });
  });
});
