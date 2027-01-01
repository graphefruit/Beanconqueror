import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { FakeMove2 } from '../../../../test-utils/fake-move2';
import { MachineTestSheetComponent } from '../machine-test-sheet.component';

/** The test of a Move 2 with the real driver, on a plugin that notes what it is asked for. */
describe('MachineTestSheetComponent with a Move 2', () => {
  let move2: FakeMove2;
  let fixture: ComponentFixture<MachineTestSheetComponent>;
  let announce: jasmine.Spy;

  beforeEach(() => {
    installFakeClock();
    move2 = new FakeMove2();
    move2.install();
    announce = jasmine.createSpy('announce');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        ...move2.providers(),
        { provide: IonModalToken, useValue: { dismiss: () => undefined } },
        { provide: LocalNetworkAccess, useValue: {} },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PREPARATION_MACHINE_TEST_VALUES_SHOWN: '{{pressure}} / {{temperature}}',
    });
    translate.use('en');
  });

  afterEach(async () => {
    fixture.destroy();
    await advance(30_000);
    discardPendingTimers();
    uninstallFakeClock();
    move2.remove();
  });

  async function open(ms: number): Promise<void> {
    fixture = TestBed.createComponent(MachineTestSheetComponent);
    fixture.componentRef.setInput('preparation', move2.method());
    fixture.componentRef.setInput('name', 'Move 2');
    fixture.componentRef.setInput('reading', 'values');
    fixture.detectChanges();
    await go(ms);
  }

  async function go(ms: number): Promise<void> {
    await advance(ms);
    fixture.detectChanges();
  }

  const steps = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')].map(
      (item) => item.textContent.replace(/\s+/g, ' ').trim(),
    );

  it('shows what it reports and sends nothing, also as it lets go', async () => {
    await open(500);
    move2.reportPressure(0);
    move2.reportTemperature(93);
    await go(3000);

    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
    expect(steps()[1]).toContain('0.0 bar / 93 °C');
    expect(announce).toHaveBeenCalledWith('PREPARATION_MACHINE_TEST_PASSED');
    expect(move2.isFree).toBeTrue();
    expect(move2.writes).toBe(0);
    expect(move2.connects).toBe(1);
  });

  it('waits for one that the phone sees late', async () => {
    move2.searchTakes = 5000;
    await open(5500);
    expect(steps()[0]).not.toContain('PREPARATION_MACHINE_STEP_FAILED');
    move2.reportPressure(1.5);
    await go(3000);

    expect(steps()[1]).toContain('1.5 bar / –');
    expect(move2.isFree).toBeTrue();
  });

  it('ends its tries for good when it does not connect, and sends nothing', async () => {
    move2.ble.inReach = false;
    await open(20_000);
    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_FAILED');
    expect(steps()[0]).toContain('MACHINE_CONNECT.TEST_ON_AND_NEARBY');
    expect(steps()[1]).toContain('PREPARATION_MACHINE_STEP_WAITING');
    const connects = move2.connects;

    move2.ble.inReach = true;
    await go(60_000);
    expect(move2.connects).toBe(connects);
    expect(move2.isFree).toBeTrue();
    expect(move2.writes).toBe(0);
  });

  it('tells of one that is connected and reports no pressure', async () => {
    await open(5500);

    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
    expect(steps()[1]).toContain('PREPARATION_MACHINE_TEST_NOTHING');
    expect(announce).toHaveBeenCalledWith(
      'PREPARATION_MACHINE_TEST_FAILED_VALUES',
    );
    expect(move2.isFree).toBeTrue();
    expect(move2.writes).toBe(0);
  });

  it('reads one that a brew holds through the brew, and leaves it connected', async () => {
    const brew = move2.heldByBrew();
    await advance(500);
    move2.reportPressure(8.9);
    move2.reportTemperature(92);
    move2.links.length = 0;
    move2.ble.written.length = 0;

    await open(3000);
    expect(steps()[1]).toContain('8.9 bar / 92 °C');
    expect(move2.links).toEqual([]);
    expect(move2.writes).toBe(0);

    brew.destroy();
  });

  it('lets go when the sheet closes in the middle of it', async () => {
    await open(500);
    fixture.destroy();
    await advance(20_000);

    expect(move2.isFree).toBeTrue();
    expect(move2.connects).toBe(1);
    expect(move2.writes).toBe(0);
  });
});
