import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';

import {
  IonBadge,
  IonCard,
  IonCheckbox,
  IonInput,
  IonItem,
  IonLabel,
  IonRange,
  IonTextarea,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import { NgxStarsComponent, NgxStarsModule } from 'ngx-stars';

import { GreenBean } from '../../../classes/green-bean/green-bean';
import { PickerFieldDirective } from '../../../directive/picker-field.directive';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { StarsNameDirective } from '../../../directive/stars-name.directive';
import { TransformDateDirective } from '../../../directive/transform-date';
import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../../../services/ports/value-picker-port';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { PhotoAddComponent } from '../../photo-add/photo-add.component';
import { mirroredFields } from '../bean-form-fields';

/** The fields of the green bean this tab edits. */
const FIELDS = [
  'name',
  'date',
  'rating',
  'weight',
  'cost',
  'aromatics',
  'cupping_points',
  'decaffeinated',
  'url',
  'ean_article_number',
  'finished',
  'note',
] as const satisfies readonly (keyof GreenBean)[];

/**
 * The general tab of the green bean add and edit forms. Its form starts from
 * the green bean it gets and writes each field the person changes straight
 * back into that green bean, which the other tab and the dialog share until
 * it is saved.
 */
@Component({
  selector: 'green-bean-general-information',
  templateUrl: './green-bean-general-information.component.html',
  styleUrls: ['./green-bean-general-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TransformDateDirective,
    NgxStarsModule,
    StarsNameDirective,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    PhotoAddComponent,
    TranslatePipe,
    IonCard,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonLabel,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonCheckbox,
    IonTextarea,
  ],
})
export class GreenBeanGeneralInformationComponent {
  private readonly platform = inject(Platform);
  private readonly valuePicker = inject(VALUE_PICKER_PORT);

  /** The green bean being added or edited; the tab changes it in place. */
  public readonly data = input.required<GreenBean>();

  private readonly mirror = mirroredFields(() => this.data(), FIELDS);
  public readonly form = this.mirror.form;
  /** The values of the form, for what the template derives from them. */
  protected readonly value = this.mirror.value;

  private readonly settings = inject(SettingsStore).settings;
  protected readonly dateFormat = computed(() => this.settings().date_format);
  /** Only a stored green bean can be finished. */
  protected readonly stored = computed(() => this.data().config.uuid !== '');

  private readonly beanRating = viewChild('beanRating', {
    read: NgxStarsComponent,
  });

  constructor() {
    // The stars take their input only when they are created, and take a
    // rating only once they are set up after their first render.
    afterRenderEffect(() => this.beanRating()?.setRating(this.value().rating));
  }

  /** In the browser the buy date is not picked. */
  public async chooseDate(event: Event): Promise<void> {
    (event.target as HTMLElement).blur();
    event.preventDefault();
    event.stopImmediatePropagation();

    if (this.platform.is('capacitor')) {
      const value = pickedDateValue(
        await this.valuePicker.pickDate(new Date()),
      );
      if (value !== undefined) {
        this.form.controls.date.setValue(value);
      }
    }
  }
}
