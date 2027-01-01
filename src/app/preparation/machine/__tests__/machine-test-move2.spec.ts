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
      MACHINE_CONNECT: { TEST_TEMPERATURE: 'Temperature {{temperature}}' },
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
    fixture.componentRef.setInput('reading', 'link');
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

  /** What stands below the step; it has room for more than it shows. */
  const found = () =>
    (
      (fixture.nativeElement as HTMLElement).querySelector('.detail')
        ?.textContent ?? ''
    ).replace(/\s+/g, ' ');

  it('has passed once it is connected, waits for no values and sends nothing', async () => {
    await open(500);

    expect(steps().length).toBe(1);
    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
    expect(found()).toBe('');
    expect(announce).toHaveBeenCalledWith('PREPARATION_MACHINE_TEST_PASSED');

    await go(3000);
    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
    expect(announce).toHaveBeenCalledTimes(2);
    expect(move2.isFree).toBeTrue();
    expect(move2.writes).toBe(0);
    expect(move2.connects).toBe(1);
  });

  it('shows a temperature that comes by itself, and no pressure', async () => {
    await open(500);
    move2.reportPressure(8.9);
    move2.reportTemperature(93);
    await go(500);

    expect(found()).toBe('Temperature 93 °C');
    expect(move2.isFree).toBeTrue();
  });

  it('can run again while it still listens, on one connection', async () => {
    await open(500);
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('.again')
      .click();
    await go(500);

    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
    expect(move2.links).toEqual(['connect', 'disconnect', 'connect']);
    await go(3000);
    expect(move2.isFree).toBeTrue();
  });

  it('waits for one that the phone sees late', async () => {
    move2.searchTakes = 5000;
    await open(4500);
    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_RUNNING');
    await go(1000);

    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_DONE');
  });

  it('ends its tries for good when it does not connect, and sends nothing', async () => {
    move2.ble.inReach = false;
    await open(20_000);
    expect(steps()[0]).toContain('PREPARATION_MACHINE_STEP_FAILED');
    expect(steps()[0]).toContain('MACHINE_CONNECT.TEST_ON_AND_NEARBY');
    const connects = move2.connects;

    move2.ble.inReach = true;
    await go(60_000);
    expect(move2.connects).toBe(connects);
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
    expect(found()).toBe('Temperature 92 °C');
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
