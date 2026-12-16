import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';

import {
  IonCard,
  IonInput,
  IonItem,
  IonLabel,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { PickerFieldDirective } from '../../../directive/picker-field.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TransformDateDirective } from '../../../directive/transform-date';
import { BEAN_FREEZING_STORAGE_ENUM } from '../../../enums/beans/beanFreezingStorage';
import { KeysPipe } from '../../../pipes/keys';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { mirroredFields } from '../bean-form-fields';

const FIELDS = [
  'frozenDate',
  'unfrozenDate',
  'frozenStorageType',
  'frozenNote',
] as const satisfies readonly (keyof Bean)[];

/** The freezing tab of the bean add and edit forms; it changes the bean it gets in place. */
@Component({
  selector: 'bean-freeze-information',
  templateUrl: './bean-freeze-information.component.html',
  styleUrls: ['./bean-freeze-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TransformDateDirective,
    TranslatePipe,
    KeysPipe,
    IonCard,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonSelect,
    SelectLabelDirective,
    IonSelectOption,
    IonLabel,
    IonTextarea,
  ],
})
export class BeanFreezeInformationComponent {
  private readonly platform = inject(Platform);
  private readonly valuePicker = inject(VALUE_PICKER_PORT);

  public readonly data = input.required<Bean>();

  private readonly mirror = mirroredFields(() => this.data(), FIELDS);
  public readonly form = this.mirror.form;
  protected readonly value = this.mirror.value;

  protected readonly settings = inject(SettingsStore).settings;
  protected readonly beanFreezingStorageEnum = BEAN_FREEZING_STORAGE_ENUM;

  public async chooseDate(
    event: Event,
    field: 'frozenDate' | 'unfrozenDate',
  ): Promise<void> {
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
}
