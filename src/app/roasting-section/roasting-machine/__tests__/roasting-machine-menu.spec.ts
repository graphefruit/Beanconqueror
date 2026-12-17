import { TestBed } from '@angular/core/testing';

import {
  ActionSheetComponent,
  ActionSheetOptions,
} from '../../../../components/ui/action-sheet/action-sheet.component';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { RoastingMachineActionRunner } from '../../../../stores/roasting-machines/roasting-machine-action-runner';
import {
  BEHMOR,
  BULLET,
  GENE,
  machineProviders,
  NANO,
  restoreLocale,
  UNNAMED,
  useEnglish,
} from '../../../../test-utils/roasting-machine-fixture';
import { RoastingMachineMenu } from '../roasting-machine-menu';

describe('RoastingMachineMenu', () => {
  afterEach(restoreLocale);

  let runner: jasmine.SpyObj<RoastingMachineActionRunner>;
  let menu: RoastingMachineMenu;
  let shown: ActionSheetOptions | undefined;

  beforeEach(() => {
    runner = jasmine.createSpyObj<RoastingMachineActionRunner>(
      'RoastingMachineActionRunner',
      ['archive', 'unarchive', 'delete'],
    );
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(false);
    runner.delete.and.resolveTo('deleted');
    TestBed.configureTestingModule({
      providers: [
        ...machineProviders([NANO, GENE, BULLET, BEHMOR, UNNAMED]).providers,
        { provide: RoastingMachineActionRunner, useValue: runner },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    useEnglish();
    spyOn(ActionSheetComponent, 'pick').and.callFake((_modals, options) => {
      shown = options;
      return Promise.resolve('DELETE');
    });
    menu = TestBed.inject(RoastingMachineMenu);
  });

  it('shows the sheet under the name and the roasts, and gives the role picked', async () => {
    expect(await menu.pick(NANO)).toBe('DELETE');

    expect(shown?.title).toBe('Kaffelogic Nano 7');
    expect(shown?.subtitle).toEqual(['6 roasts']);
    expect(
      shown?.groups().map((group) => group.actions.map((a) => a.role)),
    ).toEqual([
      ['DETAIL', 'EDIT'],
      ['ARCHIVE', 'DELETE'],
    ]);
  });

  it('leaves out Details in the detail', async () => {
    await menu.pick(BEHMOR, true);

    expect(
      shown?.groups().map((group) => group.actions.map((a) => a.role)),
    ).toEqual([['EDIT'], ['UNARCHIVE', 'DELETE']]);
  });

  it('names a machine stored without a name in its sheet', async () => {
    await menu.pick(UNNAMED);

    expect(shown?.title).toBe('Roasting machine without a name');
  });

  it('deletes with the roasts left without the machine in the message', async () => {
    const gone = jasmine.createSpy('gone');

    await menu.run(NANO, 'DELETE', gone);

    expect(runner.delete.calls.mostRecent().args).toEqual([
      { uuid: 'nano', name: 'Kaffelogic Nano 7' },
      '\u00a0· 6 roasts without a machine',
      gone,
    ]);

    await menu.run(BULLET, 'DELETE', gone);
    expect(runner.delete.calls.mostRecent().args[1]).toBe('');
  });

  it('archives and tells the page the machine is gone, only once stored', async () => {
    const gone = jasmine.createSpy('gone');

    await menu.run(GENE, 'ARCHIVE', gone);
    expect(gone).toHaveBeenCalledTimes(1);

    await menu.run(BEHMOR, 'UNARCHIVE', gone);
    expect(runner.unarchive.calls.count()).toBe(1);
    expect(gone).toHaveBeenCalledTimes(1);

    await menu.run(GENE, undefined, gone);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
