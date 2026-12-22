import { CUSTOM_ELEMENTS_SCHEMA, EventEmitter, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { NEW_TIMER_STATUS } from '../../../../brew-session/rules/timer-status';
import { Brew } from '../../../../classes/brew/brew';
import { Settings } from '../../../../classes/settings/settings';
import { BrewTimerComponent } from '../../../../components/brew-timer/brew-timer.component';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { UIHelper } from '../../../../services/uiHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { BrewMaximizeControlsComponent } from '../brew-maximize-controls.component';

describe('BrewMaximizeControlsComponent', () => {
  let fixture: ComponentFixture<BrewMaximizeControlsComponent>;
  let backButton: Subscription;
  let backHandler: () => void;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    backButton = new Subscription();
    dismiss = jasmine.createSpy('dismiss');
    const settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(new Settings());
    TestBed.configureTestingModule({
      imports: [BrewMaximizeControlsComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ModalController,
          useValue: { dismiss },
        },
        {
          provide: UIHelper,
          useValue: jasmine.createSpyObj('UIHelper', ['formatSeconds']),
        },
        { provide: UISettingsStorage, useValue: settingsStorage },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (
                _priority: number,
                handler: () => void,
              ) => {
                backHandler = handler;
                return backButton;
              },
            },
          },
        },
      ],
    });
    // Plain elements instead of the Ionic components, which would load icons.
    TestBed.overrideComponent(BrewMaximizeControlsComponent, {
      set: { imports: [TranslatePipe], schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(BrewMaximizeControlsComponent);
    fixture.componentInstance.brew = new Brew();
  });

  function controlNames(): string[] {
    const buttons: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll(
        '#informationContainer ion-button',
      ),
    );
    return buttons.map((button) => button.getAttribute('aria-label'));
  }

  it('shows no timer controls when the brew time parameter is hidden', () => {
    // Without the parameter the brew form has no timer component.
    fixture.componentInstance.brewComponent = {
      timer: undefined,
    } as BrewBrewingComponent;

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(controlNames()).toEqual([]);
  });

  it('follows the timer as it starts, pauses and resets', () => {
    const status = signal(NEW_TIMER_STATUS);
    const timer = {
      status,
      showBloomTimer: true,
      showDripTimer: false,
    } as unknown as BrewTimerComponent;
    fixture.componentInstance.brewComponent = {
      timer,
    } as BrewBrewingComponent;

    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.START_TIMER']);

    // The timer ticks outside of the zone; only its status renders again.
    status.set({ ...NEW_TIMER_STATUS, running: true, started: true });
    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.SET_BLOOM_TIME', 'A11Y.PAUSE_TIMER']);

    status.set({ ...NEW_TIMER_STATUS, started: true, hasTime: true });
    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.RESET_TIMER', 'A11Y.RESUME_TIMER']);
  });

  it('lets go of the back button when it closes or goes', () => {
    fixture.componentInstance.brewComponent = {
      timer: undefined,
    } as BrewBrewingComponent;
    fixture.detectChanges();

    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    backHandler();
    expect(dismiss).toHaveBeenCalled();
    expect(backButton.closed).toBeTrue();

    backButton = new Subscription();
    const other = TestBed.createComponent(BrewMaximizeControlsComponent);
    other.componentInstance.brew = new Brew();
    other.componentInstance.brewComponent = {
      timer: undefined,
    } as BrewBrewingComponent;
    other.detectChanges();
    other.destroy();
    expect(backButton.closed).toBeTrue();
  });

  it('writes the time of every tick into its element', async () => {
    fixture.componentInstance.brewComponent = {
      timer: undefined,
    } as BrewBrewingComponent;
    const ticked = new EventEmitter<void>();
    Object.assign(fixture.componentInstance, {
      brewTimerTickedEvent: ticked,
    });
    const helper = TestBed.inject(UIHelper) as jasmine.SpyObj<UIHelper>;
    helper.formatSeconds.and.returnValue('0:00');
    fixture.detectChanges();
    fixture.componentInstance.ionViewDidEnter();

    fixture.componentInstance.brew.brew_time = 7;
    helper.formatSeconds.and.returnValue('0:07');
    ticked.emit();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const time: HTMLElement = fixture.nativeElement.querySelector(
      '.information-tile-no-overflow',
    );
    expect(time.textContent).toBe('0:07');
    expect(helper.formatSeconds.calls.mostRecent().args).toEqual([7, 'm:ss']);

    // A brew that runs past the hour while the view is open shows the hours.
    fixture.componentInstance.brew.brew_time = 3605;
    ticked.emit();
    expect(helper.formatSeconds.calls.mostRecent().args).toEqual([
      3605,
      'H:mm:ss',
    ]);

    fixture.destroy();
    expect(ticked.observed).toBeFalse();
  });
});
