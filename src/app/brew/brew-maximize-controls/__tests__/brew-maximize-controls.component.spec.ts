import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { NEW_TIMER_STATUS } from '../../../../brew-session/rules/timer-status';
import { Settings } from '../../../../classes/settings/settings';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { FakeLiveBrew } from '../../../../test-utils/fake-live-brew';
import { BrewMaximizeControlsComponent } from '../brew-maximize-controls.component';

describe('BrewMaximizeControlsComponent', () => {
  let fixture: ComponentFixture<BrewMaximizeControlsComponent>;
  let backButton: Subscription;
  let backHandler: () => void;
  let dismiss: jasmine.Spy;
  let brew: FakeLiveBrew;

  beforeEach(() => {
    brew = new FakeLiveBrew();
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
    fixture = open();
  });

  function open(): ComponentFixture<BrewMaximizeControlsComponent> {
    const view = TestBed.createComponent(BrewMaximizeControlsComponent);
    view.componentRef.setInput('timer', brew.timer);
    view.componentRef.setInput('bar', brew.bar);
    return view;
  }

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
    brew.timer.status.set(undefined);

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(controlNames()).toEqual([]);
  });

  it('follows the timer as it starts, pauses and resets', () => {
    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.START_TIMER']);

    // The timer ticks outside of the zone; only its status renders again.
    brew.timer.status.set({
      ...NEW_TIMER_STATUS,
      running: true,
      started: true,
    });
    brew.bar.buttons.set({ phase: 'running', side: ['bloom'], main: 'finish' });
    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.SET_BLOOM_TIME', 'A11Y.PAUSE_TIMER']);

    brew.timer.status.set({
      ...NEW_TIMER_STATUS,
      started: true,
      hasTime: true,
    });
    brew.bar.buttons.set({
      phase: 'done',
      side: ['reset', 'resume'],
      main: 'save',
    });
    fixture.detectChanges();
    expect(controlNames()).toEqual(['A11Y.RESET_TIMER', 'A11Y.RESUME_TIMER']);
  });

  it('lets go of the back button when it closes or goes', () => {
    fixture.detectChanges();

    const modal = TestBed.inject(
      ModalController,
    ) as jasmine.SpyObj<ModalController>;
    backHandler();
    expect(dismiss).toHaveBeenCalled();
    expect(backButton.closed).toBeTrue();

    backButton = new Subscription();
    const other = open();
    other.detectChanges();
    other.destroy();
    expect(backButton.closed).toBeTrue();
  });

  it('writes the time of every tick into its element', async () => {
    fixture.detectChanges();
    fixture.componentInstance.ionViewDidEnter();

    brew.tick(7);
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const time: HTMLElement = fixture.nativeElement.querySelector(
      '.information-tile-no-overflow',
    );
    expect(time.textContent).toBe('0:07');

    // A brew that runs past the hour while the view is open shows the hours.
    brew.tick(3605);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(time.textContent).toBe('1:00:05');

    fixture.destroy();
    expect(brew.timer.ticks$.observed).toBeFalse();
  });
});
