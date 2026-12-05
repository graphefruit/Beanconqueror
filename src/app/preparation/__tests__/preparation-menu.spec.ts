// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  ModalController,
  NavController,
  PopoverController,
} from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PreparationDevice } from '../../../classes/preparationDevice/preparationDevice';
import {
  ActionsPopoverComponent,
  PopoverAction,
  PopoverItem,
} from '../../../components/actions-popover/actions-popover.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import {
  LONG_PRESS_HINT_KEY,
  MACHINE_ANSWER_MS,
  PreparationMenu,
} from '../preparation-menu';

function method(fields: Partial<IPreparation> = {}): IPreparation {
  const entry = new Preparation();
  entry.name = 'V60';
  entry.config.uuid = 'p1';
  Object.assign(entry, fields);
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
}

const SANREMO = {
  type: PreparationDeviceType.SANREMO_YOU,
  url: 'http://machine',
  customParams: {},
} as IPreparation['connectedPreparationDevice'];

const visible = (item: PopoverItem) =>
  typeof item.visible === 'function' ? item.visible() : item.visible !== false;

/** The roles the menu shows now. */
function rolesOf(items: PopoverItem[]): string[] {
  return items
    .filter((item): item is PopoverAction => item.itemType === 'action')
    .filter(visible)
    .map((item) => item.role);
}

/** Lets the promises that wait settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

describe('PreparationMenu', () => {
  let menu: PreparationMenu;
  let items: PopoverItem[];
  let anchor: { element: Element; card?: boolean } | undefined;
  let runner: jasmine.SpyObj<PreparationActionRunner>;
  let commands: jasmine.SpyObj<PreparationCommands>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let toast: jasmine.SpyObj<UIToast>;
  let alert: jasmine.SpyObj<UIAlert>;
  let log: jasmine.SpyObj<UILog>;
  let navigateForward: jasmine.Spy;
  let device: jasmine.SpyObj<
    PreparationDevice & {
      deviceConnected: () => Promise<boolean>;
      isTurnedOff: () => boolean;
    }
  >;

  beforeEach(() => {
    localStorage.removeItem(LONG_PRESS_HINT_KEY);
    runner = jasmine.createSpyObj<PreparationActionRunner>('Runner', [
      'archive',
      'unarchive',
      'delete',
    ]);
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(true);
    commands = jasmine.createSpyObj<PreparationCommands>('Commands', ['add']);
    commands.add.and.resolveTo('copy');
    helper = jasmine.createSpyObj<UIPreparationHelper>('Helper', [
      'editPreparation',
      'detailPreparation',
    ]);
    brewHelper = jasmine.createSpyObj<UIBrewHelper>('BrewHelper', [
      'showAssociatedBrews',
      'addBrewWithPreparation',
    ]);
    toast = jasmine.createSpyObj<UIToast>('Toast', ['showInfoToast']);
    alert = jasmine.createSpyObj<UIAlert>('Alert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    log = jasmine.createSpyObj<UILog>('Log', ['error']);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
    device = jasmine.createSpyObj('Device', [
      'deviceConnected',
      'isTurnedOff',
      'turnOnMachine',
      'turnOffMachine',
    ]);
    spyOn(Preparation.prototype, 'getConnectedDevice').and.returnValue(device);
    spyOn(ActionsPopoverComponent, 'pick').and.callFake((_modals, options) => {
      items = options.items;
      anchor = options.anchor;
      return Promise.resolve('EDIT');
    });
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        {
          provide: BrewUsageStore,
          useValue: {
            byPreparation: signal(
              new Map([['p1', { brews: 412 }]]),
            ) as unknown as Signal<unknown>,
          },
        },
        { provide: PreparationActionRunner, useValue: runner },
        { provide: PreparationCommands, useValue: commands },
        { provide: UIPreparationHelper, useValue: helper },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIAlert, useValue: alert },
        { provide: UIToast, useValue: toast },
        { provide: UILog, useValue: log },
        { provide: ModalController, useValue: {} },
        { provide: PopoverController, useValue: {} },
        { provide: NavController, useValue: { navigateForward } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      ],
    });
    menu = TestBed.inject(PreparationMenu);
  });

  it('groups editing, the brews and archiving under the name of the method', async () => {
    expect(await menu.pick(method(), new MouseEvent('click'))).toBe('EDIT');

    expect(items[0]).toEqual(
      jasmine.objectContaining({ itemType: 'header', translationKey: 'V60' }),
    );
    expect(rolesOf(items)).toEqual([
      'EDIT',
      'DETAIL',
      'SHOW_BREWS',
      'BREW',
      'REPEAT',
      'ARCHIVE',
      'DELETE',
    ]);
    const brews = items.find(
      (item) => item.itemType === 'action' && item.role === 'SHOW_BREWS',
    ) as PopoverAction;
    expect(brews.translationKey).toBe('PREPARATION_MENU_BREWS · 412');
    const remove = items.find(
      (item) => item.itemType === 'action' && item.role === 'DELETE',
    ) as PopoverAction;
    expect(remove.danger).toBeTrue();
    expect(items.filter((item) => item.itemType === 'divider').length).toBe(2);
    expect(
      items.filter((item) => item.itemType === 'status').filter(visible),
    ).toEqual([]);
  });

  it('stands below the card it was opened on, else below its button', async () => {
    const card = document.createElement('app-list-row');
    const place = document.createElement('button');
    card.append(place);
    const click = new MouseEvent('click');
    spyOnProperty(click, 'target').and.returnValue(place);

    await menu.pick(method(), click);

    expect(anchor.element).toBe(card);
    expect(anchor.card).toBeTrue();

    const head = document.createElement('ion-button');
    const inDetail = new MouseEvent('click');
    spyOnProperty(inDetail, 'target').and.returnValue(head);

    await menu.pick(method(), inDetail, 'more', true);

    expect(anchor.element).toBe(head);
    expect(anchor.card).toBeFalse();
  });

  it('starts with the hint on the first long press on this device only', async () => {
    await menu.pick(method(), new MouseEvent('click'), 'more');
    expect(
      items.filter((item) => item.itemType === 'status').filter(visible),
    ).toEqual([]);

    await menu.pick(method(), new MouseEvent('click'), 'longPress');
    const hint = items.find((item) => item.itemType === 'status');
    expect(visible(hint)).toBeTrue();
    expect(hint.itemType === 'status' && hint.translationKey()).toBe(
      'PREPARATION_LIST_LONG_PRESS_HINT',
    );

    await menu.pick(method(), new MouseEvent('click'), 'longPress');
    expect(
      visible(items.find((item) => item.itemType === 'status')),
    ).toBeFalse();
  });

  it('asks the machine and offers to switch it on in standby, keeping its answer', async () => {
    device.deviceConnected.and.resolveTo(true);
    device.isTurnedOff.and.returnValue(true);
    void menu.pick(
      method({ connectedPreparationDevice: SANREMO }),
      new MouseEvent('click'),
    );
    await settle();

    expect(rolesOf(items)).toContain('TURN_MACHINE_ON');
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_OFF');
    expect(rolesOf(items)).toContain('BARISTA');
    expect(menu.powers().get('p1')).toBe('off');
  });

  it('calls a machine that does not answer in five seconds not reachable', async () => {
    jasmine.clock().install();
    device.deviceConnected.and.returnValue(new Promise(() => undefined));
    void menu.pick(
      method({ connectedPreparationDevice: SANREMO }),
      new MouseEvent('click'),
    );
    await settle();
    expect(menu.powers().get('p1')).toBeUndefined();

    jasmine.clock().tick(MACHINE_ANSWER_MS);
    await settle();
    expect(menu.powers().get('p1')).toBe('offline');
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_ON');
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_OFF');
    jasmine.clock().uninstall();
  });

  it('offers standby while the machine is on', async () => {
    device.deviceConnected.and.resolveTo(true);
    device.isTurnedOff.and.returnValue(false);
    void menu.pick(
      method({ connectedPreparationDevice: SANREMO }),
      new MouseEvent('click'),
    );
    await settle();
    expect(rolesOf(items)).toContain('TURN_MACHINE_OFF');
  });

  it('switches the machine and says whether it worked', async () => {
    const sanremo = method({ connectedPreparationDevice: SANREMO });
    device.turnOnMachine.and.resolveTo(true);
    await menu.run(sanremo, 'TURN_MACHINE_ON', () => undefined);
    expect(toast.showInfoToast.calls.allArgs()).toContain([
      'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    ]);
    expect(menu.powers().get('p1')).toBe('on');

    device.turnOffMachine.and.rejectWith(new Error('no network'));
    await menu.run(sanremo, 'TURN_MACHINE_OFF', () => undefined);
    expect(toast.showInfoToast.calls.allArgs()).toContain([
      'TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY',
    ]);
    expect(log.error.calls.count()).toBe(1);
    expect(menu.powers().get('p1')).toBe('on');
  });

  it('opens what the entries name', async () => {
    const entry = method();
    const gone = jasmine.createSpy('gone');
    await menu.run(entry, 'EDIT', gone);
    await menu.run(entry, 'DETAIL', gone);
    await menu.run(entry, 'SHOW_BREWS', gone);
    await menu.run(entry, 'BREW', gone);
    await menu.run(entry, 'BARISTA', gone);
    await menu.run(entry, undefined, gone);

    expect(helper.editPreparation.calls.allArgs()).toContain([entry]);
    expect(helper.detailPreparation.calls.allArgs()).toContain([entry]);
    expect(brewHelper.showAssociatedBrews.calls.allArgs()).toContain([
      'p1',
      'preparation',
    ]);
    expect(brewHelper.addBrewWithPreparation.calls.first().args[0]).toEqual(
      jasmine.any(Preparation),
    );
    expect(navigateForward).toHaveBeenCalledWith('/baristamode');
    expect(gone).not.toHaveBeenCalled();
  });

  it('archives, restores and deletes through the runner, the method gone after', async () => {
    const entry = method();
    const gone = jasmine.createSpy('gone');
    await menu.run(entry, 'ARCHIVE', gone);
    await menu.run(entry, 'UNARCHIVE', gone);
    expect(gone).toHaveBeenCalledTimes(2);

    const ask = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('archive');
    runner.delete.and.callFake(async (_ref, choose) =>
      (await choose(4)) === 'archive' ? 'archived' : 'deleted',
    );
    await menu.run(entry, 'DELETE', gone);
    expect(ask.calls.first().args[3]).toEqual({
      brews: 4,
      deletePlural: 'PREPARATION_LIST_DELETE_SHEET_DELETE',
    });
    expect(gone).toHaveBeenCalledTimes(3);

    runner.archive.and.resolveTo(false);
    await menu.run(entry, 'ARCHIVE', gone);
    expect(gone).toHaveBeenCalledTimes(3);
  });

  it('duplicates the method without its machine and photos, and says so', async () => {
    await menu.run(
      method({ connectedPreparationDevice: SANREMO, attachments: ['a.jpg'] }),
      'REPEAT',
      () => undefined,
    );
    const copy = commands.add.calls.first().args[0];
    expect(copy.name).toBe('COPY V60');
    expect(copy.connectedPreparationDevice.type).toBe(
      PreparationDeviceType.NONE,
    );
    expect(copy.attachments).toEqual([]);
    expect(toast.showInfoToast.calls.allArgs()).toEqual([
      ['TOAST_PREPARATION_METHOD_REPEATED_SUCCESSFULLY'],
    ]);

    commands.add.and.resolveTo(undefined);
    await menu.run(method(), 'REPEAT', () => undefined);
    expect(toast.showInfoToast.calls.count()).toBe(1);
    expect(alert.showMessage.calls.count()).toBe(1);
  });
});
