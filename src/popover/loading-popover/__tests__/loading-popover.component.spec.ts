import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { AppEvent } from '../../../classes/appEvent/appEvent';
import { AppEventType } from '../../../enums/appEvent/appEvent';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { hardwareBack } from '../../../test-utils/hardware-back';
import { LoadingPopoverComponent } from '../loading-popover.component';

describe('LoadingPopoverComponent', () => {
  let fixture: ComponentFixture<LoadingPopoverComponent>;
  let shareService: jasmine.SpyObj<ShareService>;

  function create(inputs: Record<string, unknown>): HTMLElement {
    fixture = TestBed.createComponent(LoadingPopoverComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    const element = fixture.nativeElement as HTMLElement;
    // The theme is not loaded here, and without its side the logo grows as its picture comes.
    element.style.setProperty('--bq-space-12', '48px');
    fixture.detectChanges();
    return element;
  }

  /** What the card is told while it is shown, as UIAlert does it. */
  async function tell(state: Record<string, unknown>): Promise<void> {
    TestBed.inject(EventQueueService).dispatch(
      new AppEvent(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE, state),
    );
    await fixture.whenStable();
  }

  /** The bar of the card: whether it runs without a number, and its share. */
  function bar(): { runs: boolean; share: number } {
    const shown = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('app-rest-bar');
    return {
      runs: shown.classList.contains('waiting'),
      share: Number(shown.style.getPropertyValue('--bq-rest')),
    };
  }

  beforeEach(() => {
    shareService = jasmine.createSpyObj<ShareService>('ShareService', [
      'shareLogs',
    ]);
    shareService.shareLogs.and.resolveTo();
    TestBed.configureTestingModule({
      imports: [LoadingPopoverComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ShareService, useValue: shareService },
      ],
    });
  });

  it('shows progress messages sent from outside Angular without zone.js', async () => {
    const element = create({ message: 'Reading the label' });
    expect(element.textContent).toContain('Reading the label');

    TestBed.inject(EventQueueService).dispatch(
      new AppEvent(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE, {
        message: 'Found roaster',
      }),
    );
    await fixture.whenStable();

    expect(element.textContent).toContain('Found roaster');
    expect(element.textContent).not.toContain('Reading the label');
  });

  it('stops listening for messages once closed', () => {
    create({ message: 'Reading the label' });
    const shown = fixture.nativeElement as HTMLElement;
    fixture.destroy();

    TestBed.inject(EventQueueService).dispatch(
      new AppEvent(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE, {
        message: 'Late',
      }),
    );

    expect(shown.textContent).not.toContain('Late');
  });

  it('offers to close it and to send the logs only after the timeout', async () => {
    jasmine.clock().install();
    try {
      const element = create({
        message: 'Connecting',
        showDismissAfterSpecificTimeout: true,
      });
      jasmine.clock().tick(9999);
      await fixture.whenStable();
      expect(element.querySelectorAll('ion-button').length).toBe(0);

      jasmine.clock().tick(1);
      await fixture.whenStable();
      const buttons = element.querySelectorAll('ion-button');
      expect(buttons.length).toBe(2);

      // It ends the card, not the work, so it does not say "Cancel".
      expect([...buttons].map((button) => button.textContent.trim())).toEqual([
        'CLOSE',
        'SEND_LOGS',
      ]);
      (buttons[1] as HTMLElement).click();
      expect(shareService.shareLogs.calls.count()).toBe(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('clears the timer on close', () => {
    jasmine.clock().install();
    try {
      const element = create({
        message: 'Connecting',
        showDismissAfterSpecificTimeout: true,
      });
      fixture.destroy();
      jasmine.clock().tick(10_000);
      expect(element.querySelectorAll('ion-button').length).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('never offers to close it without the timeout option', async () => {
    jasmine.clock().install();
    try {
      const element = create({ message: 'Saving' });
      jasmine.clock().tick(60000);
      await fixture.whenStable();
      expect(element.querySelectorAll('ion-button').length).toBe(0);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('closes itself, not what lies above it', async () => {
    jasmine.clock().install();
    const overlay = (dismiss: jasmine.Spy) =>
      Object.assign(document.createElement('ion-modal'), { dismiss });
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const dismissAbove = jasmine.createSpy('dismissAbove').and.resolveTo(true);
    const own = overlay(dismiss);
    const above = overlay(dismissAbove);
    try {
      const element = create({
        message: 'Saving',
        showDismissAfterSpecificTimeout: true,
      });
      own.append(element);
      document.body.append(own, above);
      jasmine.clock().tick(10_000);
      await fixture.whenStable();

      element.querySelector('ion-button').click();

      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(dismissAbove).not.toHaveBeenCalled();
    } finally {
      own.remove();
      above.remove();
      jasmine.clock().uninstall();
    }
  });

  it('keeps Android back from what lies behind it', () => {
    const back = hardwareBack();
    create({ message: 'Saving' });
    expect(back.press()).toBe('taken');

    fixture.destroy();
    expect(back.press()).toBe('passed on');
  });

  it('has a bar without a number until it knows one', () => {
    create({ message: 'Reading the backup' });
    expect(bar()).toEqual({ runs: true, share: 0 });
  });

  it('opens with its number where it is told one', () => {
    const element = create({
      message: [{ number: '0', unit: '' }, ' of 3'],
      done: 0,
      total: 3,
    });
    expect(bar()).toEqual({ runs: false, share: 0 });
    expect(element.querySelector('.bq-figure').textContent.trim()).toBe('0');
  });

  it('fills its bar with what is done, never back and not full at the last one', async () => {
    create({ message: 'Please wait' });
    const shares: number[] = [];
    for (let at = 1; at <= 12; at++) {
      await tell({ message: `${at} of 12`, done: at - 1, total: 12 });
      expect(bar().runs).toBeFalse();
      shares.push(bar().share);
    }

    expect(shares[2]).toBeCloseTo(1 / 6);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares.at(-1)).toBeCloseTo(11 / 12);
  });

  it('has no number for a single one', async () => {
    create({ message: 'Please wait' });
    await tell({ message: '1 of 1', done: 0, total: 1 });
    expect(bar().runs).toBeTrue();
  });

  it('goes back to a bar without a number for work that has none', async () => {
    create({ message: 'Please wait' });
    await tell({ message: '60 of 60', done: 60, total: 60 });
    await tell({ message: 'Writing the archive' });

    expect(bar().runs).toBeTrue();
  });

  it('shows the numbers of its message in the digits of values', async () => {
    const element = create({ message: 'Please wait' });
    await tell({
      message: [
        'Importing ',
        { number: '3', unit: '' },
        ' of ',
        { number: '12', unit: '' },
      ],
      done: 2,
      total: 12,
    });

    expect(element.querySelector('.message').textContent.trim()).toBe(
      'Importing 3 of 12',
    );
    expect(
      [...element.querySelectorAll('.bq-figure')].map((figure) =>
        figure.textContent.trim(),
      ),
    ).toEqual(['3', '12']);
  });

  it('warns for as long as it is shown, whatever its message becomes', async () => {
    const element = create({ message: 'Do not close the app', warns: true });
    const sign = () => element.querySelector('ion-icon[name=warning-outline]');
    expect(sign()).not.toBeNull();

    await tell({ message: 'Almost done' });
    expect(sign()).not.toBeNull();
  });

  it('has the warning at the first line of a message that is lower than the logo', () => {
    const element = create({ message: 'Wait', warns: true });
    const topOf = (part: string) =>
      element.querySelector(part).getBoundingClientRect().top;
    expect(topOf('app-sentence')).toBeGreaterThan(topOf('app-busy-mark'));
    expect(topOf('ion-icon')).toBeCloseTo(topOf('app-sentence'), 0);
  });

  it('has no warning by itself', () => {
    const element = create({ message: 'Please wait' });
    expect(element.querySelector('ion-icon[name=warning-outline]')).toBeNull();
  });

  it('keeps its message in its place when it grows', async () => {
    jasmine.clock().install();
    const screen = document.createElement('div');
    screen.style.cssText =
      'position: fixed; inset: 0 auto auto 0; width: 320px; height: 600px;';
    document.body.append(screen);
    try {
      const element = create({
        message: 'Saving',
        showDismissAfterSpecificTimeout: true,
      });
      element.style.blockSize = '100%';
      screen.append(element);
      const card = element.querySelector('.card');
      const box = () => card.getBoundingClientRect();
      const nextFrames = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      await nextFrames();
      await fixture.whenStable();
      const before = box();
      expect(before.top + before.bottom).toBeCloseTo(600, 0);

      jasmine.clock().tick(10_000);
      await fixture.whenStable();
      expect(box().height).toBeGreaterThan(before.height);
      expect(box().top).toBeCloseTo(before.top, 0);

      // Where there is no room below it, it goes up instead of out of the screen.
      screen.style.height = '260px';
      await nextFrames();
      await fixture.whenStable();
      expect(box().top).toBeGreaterThanOrEqual(0);
      expect(box().bottom).toBeLessThanOrEqual(260);
    } finally {
      screen.remove();
      jasmine.clock().uninstall();
    }
  });
});
