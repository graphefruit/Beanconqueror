import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  NO_ERRORS_SCHEMA,
  output,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillStore } from '../../../../stores/mills/mill.store';
import { BrewAddComponent } from '../brew-add.component';

/** The brew form as far as its parent sees it here. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the selector of the real form
  selector: 'brew-brewing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  providers: [
    {
      provide: BrewBrewingComponent,
      useExisting: forwardRef(() => BrewingStubComponent),
    },
  ],
})
class BrewingStubComponent {
  public readonly automaticSave = output<void>();
  public readonly barButtons = () => ({
    phase: 'done',
    side: [],
    main: 'save',
  });
  public readonly barClock = () => '0:24';
  public readonly barIgnored = () => false;
  public readonly preparationDeviceSection = () => undefined;
}

/** Two new brews open at the same time, e.g. one still closing. */
describe('BrewAddComponent saving automatically', () => {
  let forms: ComponentFixture<BrewAddComponent>[];

  beforeEach(async () => {
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    const empty = {
      getAllEntries: (): unknown[] => [],
      getRawEntries: (): unknown[] => [],
      attachOnEvent: () => EMPTY,
      storageReady: () => Promise.resolve(),
      isRead: () => true,
    };
    TestBed.overrideComponent(BrewAddComponent, {
      set: {
        imports: [BrewingStubComponent, TranslatePipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        stub(UIBeanStorage, empty),
        stub(UIPreparationStorage, empty),
        stub(MillStore, { entries: (): unknown[] => [] }),
        stub(UISettingsStorage, { getSettings: () => new Settings() }),
        stub(BrewUsageStore, { byPreparation: () => new Map() }),
        stub(UIHelper, { cloneData: (value: unknown[]) => [...value] }),
        stub(EventQueueService, { on: () => EMPTY }),
        stub(UIBrewStorage, empty),
        ...[
          ModalController,
          AlertController,
          Platform,
          UIToast,
          UILog,
          UIBrewHelper,
          UIPreparationHelper,
          UIHealthKit,
          UIAlert,
          UIImage,
          BrewTrackingService,
          UIAnalytics,
          CoffeeBluetoothDevicesService,
          VisualizerService,
          TextToSpeechService,
        ].map((token) => stub(token)),
      ],
    });
    forms = [0, 1].map(() => TestBed.createComponent(BrewAddComponent));
    // The form is built a frame after its head.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    await Promise.all(forms.map((form) => form.whenStable()));
  });

  it('saves the brew whose countdown has run out, not the one of another form', () => {
    const [first, second] = forms.map((form) =>
      spyOn(form.componentInstance, 'finish').and.resolveTo(),
    );
    const brewing = forms[0].debugElement.query(
      By.directive(BrewingStubComponent),
    ).componentInstance as BrewingStubComponent;

    brewing.automaticSave.emit();

    expect(first).toHaveBeenCalledOnceWith(true);
    expect(second).not.toHaveBeenCalled();
  });
});
