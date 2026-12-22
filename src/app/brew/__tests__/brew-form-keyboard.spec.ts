import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  forwardRef,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewBarComponent } from '../../../components/ui/brew-bar/brew-bar.component';
import type {
  BrewBarButtons,
  BrewBarPhase,
} from '../../../interfaces/brew/brew-bar';
import { BrewTrackingService } from '../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { MillStore } from '../../../stores/mills/mill.store';
import { BrewAddComponent } from '../brew-add/brew-add.component';
import { BrewEditComponent } from '../brew-edit/brew-edit.component';

/** The fields of a brew: one far below the others, and the bar they belong to. */
@Component({
  selector: 'app-brew-stand-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div style="height: 900px"></div><input />',
  providers: [
    {
      provide: BrewBrewingComponent,
      useExisting: forwardRef(() => BrewStandInComponent),
    },
  ],
})
class BrewStandInComponent {
  public readonly phase = signal<BrewBarPhase>('before');
  public readonly barButtons = computed<BrewBarButtons>(() => ({
    phase: this.phase(),
    side: [],
    main: this.phase() === 'running' ? 'finish' : 'save',
  }));
  public readonly barClock = signal('0:24');
  public readonly barIgnored = signal(false);

  public preparationDeviceSection(): undefined {
    return undefined;
  }
}

/** Nothing here saves, asks or connects, so the services stay empty. */
const UNUSED = [
  AlertController,
  BeanUsageStore,
  BrewTrackingService,
  CoffeeBluetoothDevicesService,
  ModalController,
  Platform,
  TextToSpeechService,
  UIAlert,
  UIBeanHelper,
  UIBrewHelper,
  UIBrewStorage,
  UIFileHelper,
  UIHealthKit,
  UIImage,
  UILog,
  UIPreparationHelper,
  UIToast,
  VisualizerService,
];

/**
 * The open keyboard leaves the fields of a brew little room, so the bar below
 * them goes. Only while the brew runs it stays, as it has the button that
 * ends it.
 */
for (const [doing, type] of [
  ['adding', BrewAddComponent],
  ['editing', BrewEditComponent],
] as const) {
  describe(`the bar and the keyboard when ${doing} a brew`, () => {
    let fixture: ComponentFixture<BrewAddComponent | BrewEditComponent>;

    beforeEach(async () => {
      TestBed.configureTestingModule({
        providers: [
          provideTranslateService(),
          ...UNUSED.map((provide) => ({ provide, useValue: {} })),
          ...[UIBeanStorage, UIPreparationStorage].map((provide) => ({
            provide,
            useValue: {
              getAllEntries: (): unknown[] => [],
              getRawEntries: (): unknown[] => [],
              attachOnEvent: () => EMPTY,
              storageReady: () => Promise.resolve(),
              isRead: () => true,
            },
          })),
          { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
          { provide: MillStore, useValue: { entries: (): unknown[] => [] } },
          {
            provide: BrewUsageStore,
            useValue: { byPreparation: () => new Map() },
          },
          { provide: EventQueueService, useValue: { on: () => EMPTY } },
          {
            provide: UIHelper,
            useValue: { cloneData: (value: unknown[]) => [...value] },
          },
          {
            provide: UISettingsStorage,
            useValue: { getSettings: () => new Settings() },
          },
        ],
      });
      TestBed.overrideComponent(BrewStandInComponent, {
        set: { selector: 'brew-brewing' },
      });
      TestBed.overrideComponent(type, {
        set: {
          imports: [TranslatePipe, BrewStandInComponent, BrewBarComponent],
          schemas: [CUSTOM_ELEMENTS_SCHEMA],
        },
      });
      TestBed.inject(TranslateService).use('en');
      fixture = TestBed.createComponent<BrewAddComponent | BrewEditComponent>(
        type,
      );
      fixture.componentInstance.data = new Brew();
      while (!bar()) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        fixture.detectChanges();
      }
      Object.assign(content().style, {
        display: 'block',
        height: '300px',
        overflow: 'auto',
      });
    });

    const element = () => fixture.nativeElement as HTMLElement;
    const bar = () => element().querySelector('app-brew-bar');
    const content = () => element().querySelector<HTMLElement>('ion-content');
    const field = () => element().querySelector('input');

    /** The brew is in this phase now, as the timer of the form tells. */
    function brewIs(phase: BrewBarPhase): void {
      const { componentInstance } = fixture.debugElement.query(
        By.directive(BrewStandInComponent),
      );
      (componentInstance as BrewStandInComponent).phase.set(phase);
      fixture.detectChanges();
    }

    /** The keyboard tells that it opens or closes, as Capacitor passes it on. */
    function keyboard(event: 'WillShow' | 'DidShow' | 'WillHide'): void {
      window.dispatchEvent(new Event(`keyboard${event}`));
      fixture.detectChanges();
    }

    it('goes before and after the brew', () => {
      for (const phase of ['before', 'waiting', 'done'] as const) {
        brewIs(phase);
        keyboard('WillShow');
        expect(bar()).withContext(phase).toBeNull();

        keyboard('WillHide');
        expect(bar()).withContext(phase).not.toBeNull();
      }
    });

    it('stays while the brew runs', () => {
      brewIs('running');

      keyboard('WillShow');

      expect(bar()).not.toBeNull();
      expect(bar().textContent).toContain('BREW_BAR.FINISH');
    });

    it('comes back when the brew starts while a value is typed', () => {
      keyboard('WillShow');
      expect(bar()).toBeNull();

      brewIs('running');

      expect(bar()).not.toBeNull();
    });

    it('stays under the finger that ends the brew, until the keyboard closes', () => {
      brewIs('running');
      keyboard('WillShow');

      brewIs('done');
      expect(bar()).not.toBeNull();

      keyboard('WillHide');
      keyboard('WillShow');
      expect(bar()).toBeNull();
    });

    it('listens to the keyboard only as long as the form is there', () => {
      const ended = spyOn(window, 'removeEventListener').and.callThrough();

      fixture.destroy();

      expect(ended.calls.allArgs().map(([event]) => event)).toEqual(
        jasmine.arrayContaining([
          'keyboardWillShow',
          'keyboardWillHide',
          'keyboardDidShow',
        ]),
      );
    });

    describe('and the field that is typed into', () => {
      beforeEach(() => {
        jasmine.clock().install();
        field().focus({ preventScroll: true });
      });

      afterEach(() => jasmine.clock().uninstall());

      const inView = () =>
        field().getBoundingClientRect().bottom <=
        content().getBoundingClientRect().bottom;

      it('leaves it in view', () => {
        brewIs('running');
        keyboard('WillShow');
        keyboard('DidShow');
        expect(inView()).toBeFalse();

        jasmine.clock().tick(500);

        expect(inView()).toBeTrue();
      });

      it('leaves it where it is until the bar comes', () => {
        keyboard('WillShow');
        keyboard('DidShow');
        jasmine.clock().tick(500);
        expect(inView()).toBeFalse();

        brewIs('running');
        jasmine.clock().tick(500);

        expect(inView()).toBeTrue();
      });

      for (const [end, stop] of [
        ['the keyboard closed again', () => keyboard('WillHide')],
        ['the form is gone', () => fixture.destroy()],
      ] as const) {
        it(`leaves it alone once ${end}`, () => {
          brewIs('running');
          keyboard('WillShow');
          keyboard('DidShow');

          stop();
          jasmine.clock().tick(500);

          expect(inView()).toBeFalse();
        });
      }
    });
  });
}
