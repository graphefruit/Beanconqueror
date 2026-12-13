import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonIcon,
  IonInput,
  IonItem,
  IonSelect,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { EntityPickerDirective } from '../../../directive/entity-picker.directive';
import { PickerFieldDirective } from '../../../directive/picker-field.directive';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TransformDateDirective } from '../../../directive/transform-date';
import { IBeanRoastInformation } from '../../../interfaces/bean/iBeanRoastInformation';
import { DatetimePopoverComponent } from '../../../popover/datetime-popover/datetime-popover.component';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import {
  roastSeconds,
  roastTimeOfDay,
} from '../../../stores/beans/bean-form-rules';
import { roastWeightLoss } from '../../../stores/beans/bean-rules';
import { mirroredFields } from '../bean-form-fields';

const FIELDS = [
  'drop_temperature',
  'roast_length',
  'roaster_machine',
  'green_bean_weight',
  'first_crack_minute',
  'first_crack_temperature',
  'second_crack_minute',
  'second_crack_temperature',
  'outside_temperature',
  'humidity',
] as const satisfies readonly (keyof IBeanRoastInformation)[];

type TimeField = 'roast_length' | 'first_crack_minute' | 'second_crack_minute';

/**
 * The roast tab of the bean add and edit forms. It changes the roast
 * information and the roasted weight of the bean it gets in place.
 */
@Component({
  selector: 'bean-roast-information',
  templateUrl: './bean-roast-information.component.html',
  styleUrls: ['./bean-roast-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TransformDateDirective,
    EntityPickerDirective,
    TranslatePipe,
    IonCard,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonSelect,
    SelectLabelDirective,
    IonButton,
    IonIcon,
  ],
})
export class BeanRoastInformationComponent {
  private readonly platform = inject(Platform);
  private readonly modalCtrl = inject(ModalController);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);

  public readonly data = input.required<Bean>();

  private readonly roast = mirroredFields(
    () => this.data().bean_roast_information,
    FIELDS,
  );
  private readonly roasted = mirroredFields(() => this.data(), ['weight']);
  public readonly form = this.roast.form;
  public readonly weight = this.roasted.form.controls.weight;

  protected readonly weightLoss = computed(() =>
    roastWeightLoss(
      this.roast.value().green_bean_weight,
      this.roasted.value().weight,
    ),
  );
  /** The times as times of today, which the time field and picker show. */
  protected readonly times = computed(() => {
    const value = this.roast.value();
    const now = new Date();
    return {
      roast_length: roastTimeOfDay(value.roast_length, now),
      first_crack_minute: roastTimeOfDay(value.first_crack_minute, now),
      second_crack_minute: roastTimeOfDay(value.second_crack_minute, now),
    };
  });
  /** In the browser there is no scale to connect, so the buttons always show. */
  protected readonly scaleConnected = signal(this.hasScale());

  /** On devices a tap can arrive two or three times; only the first opens the picker. */
  private timePickerShown = false;

  constructor() {
    // With two scales one is connected for weighing beans when none is.
    inject(ScaleSwitch).forBeans();
    this.bleManager
      .attachOnEvent()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.scaleConnected.set(this.hasScale()));
  }

  public bluetoothScaleSetGreenBeanWeight(): void {
    this.form.controls.green_bean_weight.setValue(
      this.bleManager.getScaleWeight(),
    );
  }

  public bluetoothScaleSetRoastBeanWeight(): void {
    this.weight.setValue(this.bleManager.getScaleWeight());
  }

  public async chooseTime(event: Event, field: TimeField): Promise<void> {
    if (this.timePickerShown) {
      return;
    }
    this.timePickerShown = true;
    event.stopPropagation();
    event.stopImmediatePropagation();

    try {
      const modal = await this.modalCtrl.create({
        component: DatetimePopoverComponent,
        id: 'datetime-popover',
        cssClass: 'popover-actions',
        animated: false,
        breakpoints: [0, 0.5, 0.75, 1],
        initialBreakpoint: 0.75,
        componentProps: { displayingTime: this.times()[field] },
      });
      await modal.present();
      const { data } = await modal.onWillDismiss<{ displayingTime?: string }>();
      if (data?.displayingTime !== undefined) {
        this.form.controls[field].setValue(roastSeconds(data.displayingTime));
      }
    } finally {
      this.timePickerShown = false;
    }
  }

  private hasScale(): boolean {
    return !this.platform.is('capacitor') || !!this.bleManager.getScale();
  }
}
