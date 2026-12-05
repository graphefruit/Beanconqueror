import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  ActionsPopoverComponent,
  PopoverAction,
  PopoverItem,
} from '../../../../components/actions-popover/actions-popover.component';
import { DeleteSheetComponent } from '../../../../components/ui/delete-sheet/delete-sheet.component';
import { PREPARATION_ACTION } from '../../../../enums/preparations/preparationAction';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { storedPreparation } from '../../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationActionRunner } from '../../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { toLegacyPreparation } from '../../../../stores/preparations/preparation.store';
import {
  MACHINE_ANSWER_MS,
  PreparationDetailActions,
} from '../preparation-detail-actions';

function method(fields: Partial<IPreparation> = {}) {
  return storedPreparation('p1', { name: 'V60 02', ...fields });
}

function machine(
  type: PreparationDeviceType,
  customParams: Record<string, unknown> = {},
) {
  return method({
    connectedPreparationDevice: {
      type,
      url: 'http://machine',
      customParams,
    } as IPreparation['connectedPreparationDevice'],
  });
}

describe('PreparationDetailActions', () => {
  let actions: PreparationDetailActions;
  let runner: jasmine.SpyObj<PreparationActionRunner>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let toast: jasmine.SpyObj<UIToast>;
  let navigateForward: jasmine.Spy;
  let add: jasmine.Spy;
  let modal: { present: jasmine.Spy; onWillDismiss: jasmine.Spy };
  let create: jasmine.Spy;

  beforeEach(() => {
    runner = jasmine.createSpyObj<PreparationActionRunner>(
      'PreparationActionRunner',
      ['archive', 'unarchive', 'delete'],
    );
    helper = jasmine.createSpyObj<UIPreparationHelper>('UIPreparationHelper', [
      'editPreparation',
      'copyPreparation',
    ]);
    brewHelper = jasmine.createSpyObj<UIBrewHelper>('UIBrewHelper', [
      'showAssociatedBrews',
      'addBrewWithPreparation',
    ]);
    toast = jasmine.createSpyObj<UIToast>('UIToast', ['showInfoToast']);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    add = jasmine.createSpy('add').and.resolveTo('copy');
    modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({}),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        PreparationDetailActions,
        { provide: ModalController, useValue: { create } },
        { provide: NavController, useValue: { navigateForward } },
        {
          provide: BrewUsageStore,
          useValue: {
            byPreparation: () => new Map([['p1', { brews: 1270 }]]),
          },
        },
        { provide: PreparationActionRunner, useValue: runner },
        { provide: PreparationCommands, useValue: { add } },
        { provide: UIPreparationHelper, useValue: helper },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: UIAlert,
          useValue: jasmine.createSpyObj('UIAlert', ['showMessage']),
        },
        { provide: UIToast, useValue: toast },
        {
          provide: UIAnalytics,
          useValue: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
        },
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    actions = TestBed.inject(PreparationDetailActions);
  });

  it('shows the menu of the detail in groups, without "Details"', async () => {
    const pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(
      'ARCHIVE',
    );

    expect(
      await actions.pick(method(), 'checking', new MouseEvent('click')),
    ).toBe(PREPARATION_ACTION.ARCHIVE);
    const items = pick.calls.first().args[1].items;
    const names = items.map((item: PopoverItem) =>
      item.itemType === 'action' ? item.translationKey : '|',
    );
    expect(names).toEqual([
      'EDIT',
      '|',
      'Show brews, 1,270',
      'PREPARATION_ACTION_BREW',
      'PREPARATION_ACTION_DUPLICATE',
      '|',
      'ARCHIVE',
      'DELETE',
    ]);
    expect((items.at(-1) as PopoverAction).iconColor).toBe(
      'var(--bq-text-accent)',
    );
  });

  it('carries out the actions that stay in the detail', async () => {
    const preparation = method();
    const gone = jasmine.createSpy('gone');

    await actions.run(preparation, PREPARATION_ACTION.EDIT, gone);
    await actions.run(preparation, PREPARATION_ACTION.SHOW_BREWS, gone);
    await actions.run(preparation, 'BREW', gone);
    await actions.run(preparation, 'BARISTA', gone);
    await actions.run(preparation, undefined, gone);

    expect(helper.editPreparation.calls.allArgs()).toEqual([[preparation]]);
    expect(brewHelper.showAssociatedBrews.calls.allArgs()).toEqual([
      ['p1', 'preparation'],
    ]);
    expect(brewHelper.addBrewWithPreparation.calls.first().args[0]).toEqual(
      toLegacyPreparation(preparation),
    );
    expect(navigateForward).toHaveBeenCalledOnceWith('/baristamode');
    expect(gone).not.toHaveBeenCalled();
  });

  it('leaves the detail once the method has left its list', async () => {
    const gone = jasmine.createSpy('gone');
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(false);
    runner.delete.and.callFake(async (_ref, ask, hidden) => {
      expect(await ask(3)).toBe('archive');
      hidden?.();
      return 'deleted';
    });
    const sheet = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('archive');

    await actions.run(method(), PREPARATION_ACTION.ARCHIVE, gone);
    await actions.run(method(), 'UNARCHIVE', gone);
    await actions.run(method(), PREPARATION_ACTION.DELETE, gone);

    expect(runner.archive.calls.allArgs()).toEqual([
      [
        {
          uuid: 'p1',
          name: 'V60 02',
        },
      ],
    ]);
    expect(sheet.calls.first().args[3]).toEqual({
      brews: 3,
      deletePlural: 'PREPARATION_DETAIL_DELETE',
    });
    expect(gone).toHaveBeenCalledTimes(2);
  });

  it('leaves the detail when the sheet archives instead of deleting', async () => {
    const gone = jasmine.createSpy('gone');
    runner.delete.and.resolveTo('archived');

    await actions.run(method(), PREPARATION_ACTION.DELETE, gone);

    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('duplicates the method and says so', async () => {
    helper.copyPreparation.and.callFake((copy) => copy);

    await actions.run(method(), PREPARATION_ACTION.REPEAT, () => undefined);

    expect(add).toHaveBeenCalledTimes(1);
    expect(toast.showInfoToast.calls.allArgs()).toEqual([
      ['TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY'],
    ]);
  });

  it('opens the fields of the method in their dialog', async () => {
    const preparation = method();

    await actions.fields(preparation);

    expect(create.calls.first().args[0].componentProps).toEqual({
      preparation,
    });
    expect(modal.present.calls.count()).toBeGreaterThan(0);
  });

  describe('the machine', () => {
    let device: jasmine.SpyObj<{
      turnOnMachine: () => Promise<boolean>;
      turnOffMachine: () => Promise<boolean>;
      deviceConnected: () => Promise<boolean>;
      isTurnedOff: () => boolean;
      getOverview: () => Promise<unknown>;
    }>;

    beforeEach(() => {
      device = jasmine.createSpyObj('device', [
        'turnOnMachine',
        'turnOffMachine',
        'deviceConnected',
        'isTurnedOff',
        'getOverview',
      ]);
      // The class of a method, without importing it ahead of the services.
      const prototype = Object.getPrototypeOf(
        toLegacyPreparation(method()),
      ) as { getConnectedDevice: () => unknown };
      spyOn(prototype, 'getConnectedDevice').and.returnValue(device);
    });

    it('asks no machine that cannot be switched', async () => {
      expect(await actions.readPower(method())).toBe('checking');
      expect(
        await actions.readPower(machine(PreparationDeviceType.MOVE2)),
      ).toBe('checking');
    });

    it('asks a Sanremo YOU whether it is on', async () => {
      device.deviceConnected.and.resolveTo(true);
      device.isTurnedOff.and.returnValues(true, false);
      const sanremo = machine(PreparationDeviceType.SANREMO_YOU);

      expect(await actions.readPower(sanremo)).toBe('off');
      expect(await actions.readPower(sanremo)).toBe('on');
    });

    it('asks a Xenia for its overview', async () => {
      device.getOverview.and.resolveTo({ MA_STATUS: 0 });

      expect(
        await actions.readPower(machine(PreparationDeviceType.XENIA)),
      ).toBe('off');
    });

    it('calls a machine offline that fails or does not answer in time', async () => {
      device.deviceConnected.and.rejectWith(new Error('network'));
      const sanremo = machine(PreparationDeviceType.SANREMO_YOU);
      expect(await actions.readPower(sanremo)).toBe('offline');

      jasmine.clock().install();
      try {
        device.deviceConnected.and.returnValue(new Promise(() => undefined));
        const answer = actions.readPower(sanremo);
        jasmine.clock().tick(MACHINE_ANSWER_MS);
        expect(await answer).toBe('offline');
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('switches the machine and says whether it worked', async () => {
      const sanremo = machine(PreparationDeviceType.SANREMO_YOU);
      device.turnOnMachine.and.resolveTo(true);
      device.turnOffMachine.and.rejectWith(new Error('network'));

      expect(
        await actions.run(
          sanremo,
          PREPARATION_ACTION.TURN_MACHINE_ON,
          () => undefined,
        ),
      ).toBeTrue();
      expect(
        await actions.run(
          sanremo,
          PREPARATION_ACTION.TURN_MACHINE_OFF,
          () => undefined,
        ),
      ).toBeTrue();

      expect(toast.showInfoToast.calls.allArgs()).toEqual([
        ['TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY'],
        ['TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY'],
      ]);
    });
  });
});
