// Loaded first: preparation.ts and this helper import each other through the
// brew detail page, which needs the finished Preparation class on load.
import '../../../services/uiPreparationHelper';

import {
  provideZonelessChangeDetection,
  signal,
  Type,
  WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../services/machine-link.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIImage } from '../../../services/uiImage';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { storedPreparation } from '../../../stores/preparations/__tests__/preparation-fixtures';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { MachineWrites } from '../machine/machine-writes';
import { MachinePage } from '../machine/machine.page';
import { PreparationDetailPaneComponent } from '../preparation-detail-page/preparation-detail-pane.component';
import { PreparationDetailPage } from '../preparation-detail-page/preparation-detail.page';
import { PreparationMenu } from '../preparation-menu';

/** What the tests reach of the screens beyond their templates. */
interface Screen {
  power(): MachinePower;
  act(): Promise<void>;
}

/**
 * One machine on its page, in the details of its method (page and column)
 * and on the card of the list, which reads `PreparationMenu.powers`.
 */
describe('the state of a machine on all its screens', () => {
  let entries: WritableSignal<readonly DeepReadonly<IPreparation>[]>;
  let link: jasmine.SpyObj<MachineLink>;

  beforeEach(() => {
    // Each tap comes long after what the page showed before.
    let now = 0;
    spyOn(performance, 'now').and.callFake(() => (now += 1000));
    entries = signal([
      storedPreparation('sanremo', {
        connectedPreparationDevice: {
          type: PreparationDeviceType.SANREMO_YOU,
          url: 'http://sanremo',
          customParams: {},
        } as IPreparation['connectedPreparationDevice'],
      }),
    ]);
    link = jasmine.createSpyObj<MachineLink>('MachineLink', [
      'readPower',
      'switchPower',
    ]);
    link.readPower.and.resolveTo('off');
    link.switchPower.and.callFake((_preparation, to) => {
      link.readPower.and.resolveTo(to);
      return Promise.resolve(true);
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: PreparationStore, useValue: { entries } },
        { provide: MachineLink, useValue: link },
        { provide: MachineWrites, useValue: {} },
        { provide: BrewUsageStore, useValue: {} },
        { provide: PreparationActionRunner, useValue: {} },
        { provide: UIPreparationHelper, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: UIImage, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        {
          provide: UIToast,
          useValue: {
            showInfoToast: () => Promise.resolve(),
            showErrorToast: () => Promise.resolve(),
          },
        },
        { provide: ModalController, useValue: {} },
        { provide: NavController, useValue: {} },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      ],
    });
    // What the screens draw has specs of its own.
    for (const screen of [
      MachinePage,
      PreparationDetailPage,
      PreparationDetailPaneComponent,
    ]) {
      TestBed.overrideComponent(screen, { set: { template: '', imports: [] } });
    }
  });

  /** Opens a screen of the method; the machine is asked as it opens. */
  async function open(
    screen: Type<unknown>,
    input: string,
    value: unknown,
  ): Promise<Screen> {
    const fixture = TestBed.createComponent(screen);
    fixture.componentRef.setInput(input, value);
    await fixture.whenStable();
    return fixture.componentInstance as Screen;
  }
  const openPage = () => open(MachinePage, 'uuid', 'sanremo');
  const openDetail = () => open(PreparationDetailPage, 'uuid', 'sanremo');
  const openPane = () =>
    open(PreparationDetailPaneComponent, 'preparation', entries()[0]);
  const onCard = () => TestBed.inject(PreparationMenu).powers().get('sanremo');

  /** Lets the answers of the machine arrive. */
  const answered = () => new Promise<void>((resolve) => setTimeout(resolve));

  it('shows a machine switched on its page in the details and on the card', async () => {
    const detail = await openDetail();
    const pane = await openPane();
    await answered();
    expect([detail.power(), pane.power(), onCard()]).toEqual([
      'off',
      'off',
      'off',
    ]);

    const page = await openPage();
    await answered();
    await page.act();

    expect(link.switchPower.calls.mostRecent().args[1]).toBe('on');
    expect([page.power(), detail.power(), pane.power(), onCard()]).toEqual([
      'on',
      'on',
      'on',
      'on',
    ]);
  });

  it('does not take an answer from before the machine was switched', async () => {
    let answerLate: (power: MachinePower) => void = () => undefined;
    link.readPower.and.returnValue(
      new Promise<MachinePower>((resolve) => (answerLate = resolve)),
    );
    const detail = await openDetail();
    link.readPower.and.resolveTo('off');
    const page = await openPage();
    await answered();
    await page.act();

    answerLate('off');
    await answered();

    expect([page.power(), detail.power(), onCard()]).toEqual([
      'on',
      'on',
      'on',
    ]);
  });

  it('says that the machine is asked until its new answer is there', async () => {
    const detail = await openDetail();
    await answered();

    let answer: (power: MachinePower) => void = () => undefined;
    link.readPower.and.returnValue(
      new Promise<MachinePower>((resolve) => (answer = resolve)),
    );
    const again = await openDetail();
    expect(again.power()).toBe('checking');
    // The card keeps the last answer, so it does not flicker.
    expect(onCard()).toBe('off');

    answer('off');
    await answered();
    expect([again.power(), detail.power(), onCard()]).toEqual([
      'off',
      'off',
      'off',
    ]);
  });
});
