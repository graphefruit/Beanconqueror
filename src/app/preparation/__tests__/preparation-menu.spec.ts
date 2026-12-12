// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  ActionSheetComponent,
  ActionSheetOptions,
  SheetGroup,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import {
  MachinePower,
  machinePowerMenu,
} from '../../../stores/preparations/preparation-device-rules';
import { PreparationMenu } from '../preparation-menu';

function method(fields: Partial<IPreparation> = {}): IPreparation {
  const entry = new Preparation();
  entry.name = 'V60';
  entry.type = PREPARATION_TYPES.V60;
  entry.config.uuid = 'p1';
  Object.assign(entry, fields);
  return JSON.parse(JSON.stringify(entry)) as IPreparation;
}

const SANREMO = {
  type: PreparationDeviceType.SANREMO_YOU,
  url: 'http://machine',
  customParams: {},
} as IPreparation['connectedPreparationDevice'];

/** The roles the sheet shows now. */
function rolesOf(groups: readonly SheetGroup[]): string[] {
  return groups.flatMap((group) => group.actions.map((entry) => entry.role));
}

/** Lets the promises that wait settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

describe('PreparationMenu', () => {
  let menu: PreparationMenu;
  let options: ActionSheetOptions;
  const items = () => options.groups();
  let runner: jasmine.SpyObj<PreparationActionRunner>;
  let helper: jasmine.SpyObj<UIPreparationHelper>;
  let brewHelper: jasmine.SpyObj<UIBrewHelper>;
  let toast: jasmine.SpyObj<UIToast>;
  let link: jasmine.SpyObj<MachineLink>;
  let navigateForward: jasmine.Spy;
  let viewPhotos: jasmine.Spy;

  beforeEach(() => {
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
      'editCustomParameters',
    ]);
    // The wizard closed without a machine.
    helper.connectDevice.and.resolveTo(PreparationDeviceType.NONE);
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
    viewPhotos = jasmine.createSpy('viewPhotos').and.resolveTo();
    spyOn(ActionSheetComponent, 'pick').and.callFake((_modals, opened) => {
      options = opened;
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
        { provide: UIImage, useValue: { viewPhotos } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: UIToast, useValue: toast },
        { provide: MachineLink, useValue: link },
        { provide: ModalController, useValue: {} },
        { provide: NavController, useValue: { navigateForward } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      ],
    });
    menu = TestBed.inject(PreparationMenu);
  });

  it('groups the details, the brews and archiving under the name of the method', async () => {
    TestBed.inject(TranslateService).use('de');

    expect(await menu.pick(method())).toBe('EDIT');

    expect(options.id).toBe('preparation-actions');
    expect(options.title).toBe('V60');
    expect(options.tablet).toBeFalse();
    expect(
      items().map((group) => group.actions.map((entry) => entry.role)),
    ).toEqual([
      ['DETAIL', 'EDIT'],
      ['SHOW_BREWS', 'BREW', 'REPEAT', 'CUSTOM_PARAMETERS'],
      ['ARCHIVE', 'DELETE'],
    ]);
    expect(items()[1].actions[0]).toEqual({
      role: 'SHOW_BREWS',
      translationKey: 'POPOVER_SHOW_BREWS',
      icon: 'reorder-three-outline',
      count: '412',
    });
    expect(items()[2].actions[1].danger).toBeTrue();
    expect(items().some((group) => group.status)).toBeFalse();
  });

  it('has no details in the detail', async () => {
    await menu.pick(method(), true);

    expect(rolesOf(items()).slice(0, 2)).toEqual(['EDIT', 'SHOW_BREWS']);
  });

  it('asks the machine and offers to switch it on in standby, keeping its answer', async () => {
    link.readPower.and.resolveTo('off');
    void menu.pick(method({ connectedPreparationDevice: SANREMO }));
    await settle();

    expect(rolesOf(items())).toContain('TURN_MACHINE_ON');
    expect(rolesOf(items())).not.toContain('TURN_MACHINE_OFF');
    expect(rolesOf(items())).toContain('BARISTA');
    expect(menu.powers().get('p1')).toBe('off');
  });

  it('offers no switch while the machine is asked or not reachable', async () => {
    let answer: (power: MachinePower) => void = () => undefined;
    link.readPower.and.returnValue(
      new Promise<MachinePower>((resolve) => (answer = resolve)),
    );
    void menu.pick(method({ connectedPreparationDevice: SANREMO }));
    await settle();
    expect(menu.powers().get('p1')).toBeUndefined();
    expect(rolesOf(items())).not.toContain('TURN_MACHINE_ON');
    // The state heads the group that switches the machine.
    expect(items()[1].status).toBe(machinePowerMenu('checking').status);

    answer('offline');
    await settle();
    expect(items()[1].status).toBe(machinePowerMenu('offline').status);
    expect(menu.powers().get('p1')).toBe('offline');
    expect(rolesOf(items())).not.toContain('TURN_MACHINE_ON');
    expect(rolesOf(items())).not.toContain('TURN_MACHINE_OFF');
  });

  it('offers standby while the machine is on', async () => {
    link.readPower.and.resolveTo('on');
    void menu.pick(method({ connectedPreparationDevice: SANREMO }));
    await settle();
    expect(rolesOf(items())).toContain('TURN_MACHINE_OFF');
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
      'TOAST_PREPARATION_MACHINE_TURN_OFF_FAILED_NETWORK',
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
    // The barista mode brews with the machine of this method.
    expect(navigateForward).toHaveBeenCalledWith('/baristamode', {
      queryParams: { preparation: 'p1' },
    });
    expect(gone).not.toHaveBeenCalled();
  });

  it('opens the fields, the photos and the machine as the former menu did', async () => {
    const entry = method({ attachments: ['photo.jpg'] });
    const machine = method({ connectedPreparationDevice: SANREMO });
    const gone = jasmine.createSpy('gone');

    expect(await menu.run(entry, 'CUSTOM_PARAMETERS', gone)).toBeFalse();
    await menu.run(entry, 'PHOTO_GALLERY', gone);
    await menu.run(entry, 'CONNECT_DEVICE', gone);
    await menu.run(machine, 'EDIT_DEVICE_CONNECTION', gone);

    expect(helper.editCustomParameters.calls.allArgs()).toEqual([[entry]]);
    expect(viewPhotos).toHaveBeenCalledOnceWith(jasmine.any(Preparation));
    expect(
      (viewPhotos.calls.first().args[0] as Preparation).attachments,
    ).toEqual(['photo.jpg']);
    expect(helper.connectDevice.calls.allArgs()).toEqual([[entry]]);
    expect(navigateForward).toHaveBeenCalledOnceWith([
      '/home/profile/preparations',
      'p1',
      'machine',
    ]);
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

  it('goes on to the page of any machine the wizard just connected, not over a brew', async () => {
    const link = ['/home/profile/preparations', 'p1', 'machine'];
    for (const type of [
      PreparationDeviceType.SANREMO_YOU,
      PreparationDeviceType.XENIA,
      PreparationDeviceType.METICULOUS,
      PreparationDeviceType.GAGGIMATE,
      PreparationDeviceType.GAGGIUINO,
      PreparationDeviceType.MOVE2,
    ]) {
      navigateForward.calls.reset();
      helper.connectDevice.and.resolveTo(type);
      await menu.machineSettings(method());
      await menu.machineSettings(method(), true);
      expect(navigateForward).withContext(type).toHaveBeenCalledOnceWith(link);
    }

    navigateForward.calls.reset();
    helper.connectDevice.and.resolveTo(PreparationDeviceType.NONE);
    await menu.machineSettings(method());
    expect(navigateForward).not.toHaveBeenCalled();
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
      archived: false,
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
