import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonCard,
  IonCheckbox,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { Bean } from '../../../classes/bean/bean';
import { PickerFieldDirective } from '../../../directive/picker-field.directive';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { StarsNameDirective } from '../../../directive/stars-name.directive';
import { TransformDateDirective } from '../../../directive/transform-date';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../../enums/beans/mix';
import { ROASTS_ENUM } from '../../../enums/beans/roasts';
import { KeysPipe } from '../../../pipes/keys';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { beanFormFields } from '../../../stores/beans/bean-field-rows-rules';
import { varietiesForMix } from '../../../stores/beans/bean-form-rules';
import { roastShownAs } from '../../../stores/beans/bean-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { ratingAsStars } from '../../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { PhotoAddComponent } from '../../photo-add/photo-add.component';
import { SuggestionListComponent } from '../../suggestion-list/suggestion-list.component';
import { mirroredFields } from '../bean-form-fields';

/** The fields of the bean this tab edits. */
const FIELDS = [
  'name',
  'roaster',
  'buyDate',
  'bestDate',
  'openDate',
  'roastingDate',
  'bean_roasting_type',
  'roast_range',
  'roast',
  'roast_custom',
  'rating',
  'beanMix',
  'weight',
  'cost',
  'aromatics',
  'cupping_points',
  'decaffeinated',
  'url',
  'ean_article_number',
  'co2e_kg',
  'finished',
  'note',
] as const satisfies readonly (keyof Bean)[];

type DateField = 'buyDate' | 'bestDate' | 'openDate' | 'roastingDate';

/**
 * The general tab of the bean add and edit forms. Its form starts from the
 * bean it gets and writes each field the person changes straight back into
 * that bean, which the other tabs and the dialog share until it is saved.
 */
@Component({
  selector: 'bean-general-information',
  templateUrl: './bean-general-information.component.html',
  styleUrls: ['./bean-general-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TransformDateDirective,
    NgxStarsModule,
    StarsNameDirective,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    PhotoAddComponent,
    SuggestionListComponent,
    TranslatePipe,
    KeysPipe,
    ToFixedPipe,
    IonCard,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonLabel,
    IonSelect,
    SelectLabelDirective,
    IonSelectOption,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonButton,
    IonIcon,
    IonCheckbox,
    IonTextarea,
  ],
})
export class BeanGeneralInformationComponent {
  private readonly platform = inject(Platform);
  private readonly beanStore = inject(BeanStore);
  private readonly valuePicker = inject(VALUE_PICKER_PORT);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);

  /** The bean being added or edited; the tab changes it in place. */
  public readonly data = input.required<Bean>();

  private readonly mirror = mirroredFields(() => this.data(), FIELDS);
  public readonly form = this.mirror.form;
  /** The values of the form, for what the template derives from them. */
  protected readonly value = this.mirror.value;

  protected readonly settings = inject(SettingsStore).settings;
  protected readonly fields = computed(() =>
    beanFormFields(this.settings().bean_manage_parameters),
  );
  protected readonly showRatingStars = computed(() =>
    ratingAsStars(
      this.settings().bean_rating,
      this.settings().bean_rating_steps,
    ),
  );
  protected readonly customRoast = computed(
    () => roastShownAs({ roast: this.value().roast }) === 'custom',
  );
  /** Only a stored bean can be finished. */
  protected readonly stored = computed(() => this.data().config.uuid !== '');
  /** In the browser there is no scale to connect, so the button always shows. */
  protected readonly scaleConnected = signal(this.hasScale());

  protected readonly roastsEnum = ROASTS_ENUM;
  protected readonly mixEnum = BEAN_MIX_ENUM;
  protected readonly beanRoastingTypeEnum = BEAN_ROASTING_TYPE_ENUM;

  /** The roasters of all stored beans. */
  public readonly storedRoasters = (): string[] =>
    this.beanStore
      .entries()
      .map((bean) => bean.roaster)
      .filter((roaster) => typeof roaster === 'string');

  private readonly beanStars = viewChild('beanStars', {
    read: NgxStarsComponent,
  });
  private readonly beanRating = viewChild('beanRating', {
    read: NgxStarsComponent,
  });

  constructor() {
    // With two scales one is connected for weighing beans when none is.
    inject(ScaleSwitch).forBeans();
    this.bleManager
      .attachOnEvent()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.scaleConnected.set(this.hasScale()));
    // The stars take their input only when they are created.
    effect(() => this.beanStars()?.setRating(this.value().roast_range));
    effect(() => this.beanRating()?.setRating(this.value().rating));
  }

  public pinFormatter(value: number): string {
    const parsedFloat = parseFloat(String(value));
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }

  public bluetoothScaleSetBeanWeight(): void {
    this.form.controls.weight.setValue(this.bleManager.getScaleWeight());
  }

  public async chooseDate(event: Event, field: DateField): Promise<void> {
    (event.target as HTMLElement).blur();
    event.preventDefault();
    event.stopImmediatePropagation();

    if (this.platform.is('capacitor')) {
      const value = pickedDateValue(
        await this.valuePicker.pickDate(new Date()),
      );
      if (value !== undefined) {
        this.form.controls[field].setValue(value);
      }
    } else {
      this.form.controls[field].setValue(new Date().toISOString());
    }
  }

  public beanMixChanged(): void {
    const bean = this.data();
    bean.bean_information = varietiesForMix(
      bean.beanMix,
      bean.bean_information,
    );
  }

  private hasScale(): boolean {
    return !this.platform.is('capacitor') || !!this.bleManager.getScale();
  }
}
