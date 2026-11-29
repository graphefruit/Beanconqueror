import { signal } from '@angular/core';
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

  const columns = (): string[] =>
    Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll(
        'ion-row[aria-hidden] ion-col',
      ),
    ).map((col) => col.textContent.trim());

  beforeEach(() => {
    const settings = new Settings();
    settings.brew_timer_show_hours = false;
    settings.brew_timer_show_minutes = true;
    settings.brew_milliseconds = false;
    change = jasmine.createSpy('change').and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: {} },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal<DeepReadonly<ISettings>>(settings),
          },
        },
        { provide: SettingsCommands, useValue: { change } },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
    fixture = TestBed.createComponent(DatetimePopoverComponent);
    popover = fixture.componentInstance;
    popover.displayingTime = new Date(2026, 0, 1, 0, 2, 5).toISOString();
    fixture.detectChanges();
  });

  it('shows the columns of the stored settings', () => {
    expect(columns()).toEqual(['TIMER_MINUTES', 'TIMER_SECONDS']);
    expect(popover.colSize).toBe(6);
  });

  it('stores showing the hours and shows them', async () => {
    const saved = popover.showHours(true);
    fixture.detectChanges();
    expect(columns()).toEqual(['TIMER_HOUR', 'TIMER_MINUTES', 'TIMER_SECONDS']);

    expect(await saved).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({ brew_timer_show_hours: true });
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('stores hiding the minutes', async () => {
    expect(await popover.showMinutes(false)).toBeTrue();
    expect(change).toHaveBeenCalledOnceWith({
      brew_timer_show_minutes: false,
    });
  });

  it('tells when showing the hours was not stored and shows the stored columns again', async () => {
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
    change.and.resolveTo(false);

    expect(await popover.showMinutes(false)).toBeFalse();
    fixture.detectChanges();

    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(popover.settings().brew_timer_show_minutes).toBeTrue();
  });
});
