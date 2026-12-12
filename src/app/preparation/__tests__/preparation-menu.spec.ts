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
import {
  ActionsPopoverComponent,
  PopoverAction,
  PopoverItem,
} from '../../../components/actions-popover/actions-popover.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { LONG_PRESS_HINT_KEY, PreparationMenu } from '../preparation-menu';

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
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let toast: jasmine.SpyObj<UIToast>;
  let link: jasmine.SpyObj<MachineLink>;
  let navigateForward: jasmine.Spy;

  beforeEach(() => {
    localStorage.removeItem(LONG_PRESS_HINT_KEY);
    runner = jasmine.createSpyObj<PreparationActionRunner>('Runner', [
      'archive',
      'unarchive',
      'delete',
    ]);
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(true);
    helper = jasmine.createSpyObj<UIPreparationHelper>('Helper', [
      'editPreparation',
      'duplicatePreparation',
      'connectDevice',
    ]);
    brewHelper = jasmine.createSpyObj<UIBrewHelper>('BrewHelper', [
      'showAssociatedBrews',
      'addBrewWithPreparation',
    ]);
    toast = jasmine.createSpyObj<UIToast>('Toast', ['showInfoToast']);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'readPower',
      'switchPower',
    ]);
    navigateForward = jasmine.createSpy('navigateForward').and.resolveTo(true);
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
        { provide: UIPreparationHelper, useValue: helper },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIToast, useValue: toast },
        { provide: MachineLink, useValue: link },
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
    link.readPower.and.resolveTo('off');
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

  it('offers no switch while the machine is asked or not reachable', async () => {
    let answer: (power: MachinePower) => void = () => undefined;
    link.readPower.and.returnValue(
      new Promise<MachinePower>((resolve) => (answer = resolve)),
    );
    void menu.pick(
      method({ connectedPreparationDevice: SANREMO }),
      new MouseEvent('click'),
    );
    await settle();
    expect(menu.powers().get('p1')).toBeUndefined();
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_ON');

    answer('offline');
    await settle();
    expect(menu.powers().get('p1')).toBe('offline');
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_ON');
    expect(rolesOf(items)).not.toContain('TURN_MACHINE_OFF');
  });

  it('offers standby while the machine is on', async () => {
    link.readPower.and.resolveTo('on');
    void menu.pick(
      method({ connectedPreparationDevice: SANREMO }),
      new MouseEvent('click'),
    );
    await settle();
    expect(rolesOf(items)).toContain('TURN_MACHINE_OFF');
  });

  it('switches the machine and says whether it worked', async () => {
    const sanremo = method({ connectedPreparationDevice: SANREMO });
    link.switchPower.and.resolveTo(true);
    await menu.run(sanremo, 'TURN_MACHINE_ON', () => undefined);
    expect(link.switchPower.calls.mostRecent().args).toEqual([sanremo, 'on']);
    expect(toast.showInfoToast.calls.allArgs()).toContain([
      'TOAST_PREPARATION_MACHINE_TURNED_ON_SUCCESSFULLY',
    ]);
    expect(menu.powers().get('p1')).toBe('on');

    link.switchPower.and.resolveTo(false);
    await menu.run(sanremo, 'TURN_MACHINE_OFF', () => undefined);
    expect(toast.showInfoToast.calls.allArgs()).toContain([
      'TOAST_PREPARATION_MACHINE_TURNED_OFF_UNSUCCESSFULLY',
    ]);
    expect(menu.powers().get('p1')).toBe('on');
  });

  it('opens what the entries name', async () => {
    const entry = method();
    const gone = jasmine.createSpy('gone');
    await menu.run(entry, 'EDIT', gone);
    await menu.run(entry, 'DETAIL', gone);
    await menu.run(entry, 'REPEAT', gone);
    await menu.run(entry, 'SHOW_BREWS', gone);
    await menu.run(entry, 'BREW', gone);
    await menu.run(entry, 'BARISTA', gone);
    await menu.run(entry, undefined, gone);

    expect(helper.editPreparation.calls.allArgs()).toContain([entry]);
    expect(navigateForward).toHaveBeenCalledWith([
      '/home/profile/preparations',
      'p1',
    ]);
    // Duplicate opens the form of a copy; only its "Save" adds it.
    expect(helper.duplicatePreparation.calls.allArgs()).toEqual([[entry]]);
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

  it('opens the page of a machine, and the wizard without one or over a brew', async () => {
    const machine = method({ connectedPreparationDevice: SANREMO });
    await menu.machineSettings(machine);

    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'p1',
      'machine',
    ]);
    expect(helper.connectDevice.calls.count()).toBe(0);

    const none = method();
    await menu.machineSettings(none);
    await menu.machineSettings(machine, true);

    expect(helper.connectDevice.calls.allArgs()).toEqual([[none], [machine]]);
    expect(navigateForward).toHaveBeenCalledTimes(1);
  });

  it('goes on to the page of a Sanremo YOU the wizard just connected, not over a brew', async () => {
    helper.connectDevice.and.resolveTo(PreparationDeviceType.SANREMO_YOU);
    await menu.machineSettings(method());
    await menu.machineSettings(method(), true);

    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'p1',
      'machine',
    ]);

    // Only its wizard ends on "Changeable on the machine page".
    for (const type of [
      PreparationDeviceType.XENIA,
      PreparationDeviceType.MOVE2,
      PreparationDeviceType.NONE,
    ]) {
      helper.connectDevice.and.resolveTo(type);
      await menu.machineSettings(method());
    }
    expect(navigateForward).toHaveBeenCalledTimes(1);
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

  it('asks only a machine that can be switched', async () => {
    expect(await menu.readPower(method())).toBe('checking');
    expect(
      await menu.readPower(
        method({
          connectedPreparationDevice: {
            ...SANREMO,
            type: PreparationDeviceType.MOVE2,
          },
        }),
      ),
    ).toBe('checking');
    expect(link.readPower.calls.count()).toBe(0);

    link.readPower.and.resolveTo('off');
    const xenia = method({
      connectedPreparationDevice: {
        ...SANREMO,
        type: PreparationDeviceType.XENIA,
      },
    });
    expect(await menu.readPower(xenia)).toBe('off');
    expect(link.readPower.calls.allArgs()).toEqual([[xenia]]);
    expect(menu.powers().get('p1')).toBe('off');
  });

  it('tells whether the entry switched the machine, so its state is asked again', async () => {
    link.switchPower.and.resolveTo(true);
    const sanremo = method({ connectedPreparationDevice: SANREMO });

    expect(await menu.run(sanremo, 'TURN_MACHINE_ON', () => undefined)).toBe(
      true,
    );
    expect(await menu.run(sanremo, 'EDIT', () => undefined)).toBe(false);
    expect(await menu.run(sanremo, 'ARCHIVE', () => undefined)).toBe(false);
  });
});
