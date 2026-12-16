import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UIAlert } from '../../../services/uiAlert';
import { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { DatetimePopoverComponent } from '../datetime-popover.component';

describe('DatetimePopoverComponent', () => {
  let fixture: ComponentFixture<DatetimePopoverComponent>;
  let popover: DatetimePopoverComponent;
  let change: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let stored: WritableSignal<DeepReadonly<ISettings>>;

  /** Opens the dialog with the given columns shown besides the seconds. */
  const open = (
    shown: Pick<
      ISettings,
      'brew_timer_show_hours' | 'brew_timer_show_minutes' | 'brew_milliseconds'
    > = {
      brew_timer_show_hours: false,
      brew_timer_show_minutes: true,
      brew_milliseconds: false,
    },
  ): void => {
    stored.update((settings) => ({ ...settings, ...shown }));
    fixture.detectChanges();
  };

  const columns = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'ion-row[aria-hidden] ion-col',
      ),
    ).map((col) => col.textContent.trim());

  beforeEach(() => {
    stored = signal<DeepReadonly<ISettings>>(new Settings());
    change = jasmine.createSpy('change').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        {
          provide: SettingsStore,
          useValue: { settings: stored },
        },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    fixture = TestBed.createComponent(DatetimePopoverComponent);
    popover = fixture.componentInstance;
    popover.displayingTime = new Date(2026, 0, 1, 0, 2, 5).toISOString();
  });

  it('shows the columns of the stored settings', () => {
    open();
    expect(columns()).toEqual(['TIMER_MINUTES', 'TIMER_SECONDS']);
    expect(popover.colSize).toBe(6);
  });

  it('stores showing the hours and shows them', async () => {
    open();
    const saved = popover.showHours(true);
    fixture.detectChanges();
    expect(columns()).toEqual(['TIMER_HOUR', 'TIMER_MINUTES', 'TIMER_SECONDS']);

    expect(await saved).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({ brew_timer_show_hours: true });
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stores hiding the minutes', async () => {
    open();
    expect(await popover.showMinutes(false)).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({
      brew_timer_show_minutes: false,
    });
  });

  it('tells when showing the hours was not stored and shows the stored columns again', async () => {
    open();
    change.and.resolveTo(false);

    expect(await popover.showHours(true)).toBeFalse();
    fixture.detectChanges();

    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(columns()).toEqual(['TIMER_MINUTES', 'TIMER_SECONDS']);
  });

  it('tells when hiding the minutes was not stored', async () => {
    open();
    change.and.resolveTo(false);

    expect(await popover.showMinutes(false)).toBeFalse();
    fixture.detectChanges();

    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(popover.settings().brew_timer_show_minutes).toBeTrue();
  });

  it('sizes the columns to fill the row', () => {
    const cases: [boolean, boolean, boolean, number][] = [
      [false, false, false, 12],
      [true, false, false, 6],
      [false, false, true, 6],
      [true, true, false, 4],
      [false, true, true, 4],
      [true, true, true, 3],
    ];
    for (const [hours, minutes, milliseconds, size] of cases) {
      stored.update((settings) => ({
        ...settings,
        brew_timer_show_hours: hours,
        brew_timer_show_minutes: minutes,
        brew_milliseconds: milliseconds,
      }));
      expect(popover.getColSize())
        .withContext(`${hours} ${minutes} ${milliseconds}`)
        .toBe(size);
    }
  });

  it('sizes the columns when it opens', () => {
    open({
      brew_timer_show_hours: true,
      brew_timer_show_minutes: true,
      brew_milliseconds: true,
    });

    expect(popover.colSize).toBe(3);
  });

  it('moves through every shown field', () => {
    open({
      brew_timer_show_hours: true,
      brew_timer_show_minutes: true,
      brew_milliseconds: true,
    });

    expect(popover.getVisibleInputs()).toEqual([
      popover.hourInput,
      popover.minuteInput,
      popover.secondInput,
      popover.millisecondInput,
    ]);
  });

  it('moves through the seconds alone when nothing else is shown', () => {
    open({
      brew_timer_show_hours: false,
      brew_timer_show_minutes: false,
      brew_milliseconds: false,
    });

    expect(popover.getVisibleInputs()).toEqual([popover.secondInput]);
    expect(popover.colSize).toBe(12);
  });

  it('leaves out a field whose setting is off even while it is still rendered', () => {
    open({
      brew_timer_show_hours: true,
      brew_timer_show_minutes: true,
      brew_milliseconds: true,
    });
    stored.update((settings) => ({
      ...settings,
      brew_timer_show_hours: false,
      brew_timer_show_minutes: false,
      brew_milliseconds: false,
    }));

    expect(popover.getVisibleInputs()).toEqual([popover.secondInput]);
  });
});
