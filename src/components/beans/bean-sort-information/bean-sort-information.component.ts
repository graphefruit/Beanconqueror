import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { FormArray, ReactiveFormsModule } from '@angular/forms';

import { IonButton, IonCard, IonIcon, IonInput, IonItem } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, copyOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { GreenBean } from '../../../classes/green-bean/green-bean';
import { PreventCharacterDirective } from '../../../directive/prevent-character.directive';
import { RemoveEmptyNumberDirective } from '../../../directive/remove-empty-number.directive';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { storedVarietyValues } from '../../../stores/beans/bean-form-rules';
import { isBlend } from '../../../stores/beans/bean-rules';
import { BeanStore } from '../../../stores/beans/bean.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SuggestionListComponent } from '../../suggestion-list/suggestion-list.component';
import { FieldsForm, mirroredForm } from '../bean-form-fields';

const FIELDS = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'harvest_time',
  'variety',
  'processing',
  'certification',
  'percentage',
  'purchasing_price',
  'fob_price',
] as const satisfies readonly (keyof IBeanInformation)[];

/** The fields that suggest the values of the stored beans. */
const SUGGESTED_FIELDS = [
  'country',
  'region',
  'farm',
  'farmer',
  'variety',
  'processing',
  'certification',
] as const;
type SuggestedField = (typeof SUGGESTED_FIELDS)[number];
type VarietyForm = FieldsForm<IBeanInformation, (typeof FIELDS)[number]>;

/**
 * The varieties tab of the bean and green bean forms: a card per variety,
 * and for a blend the tools to add, copy and delete them. It changes the
 * varieties of the bean it gets in place.
 */
@Component({
  selector: 'bean-sort-information',
  templateUrl: './bean-sort-information.component.html',
  styleUrls: ['./bean-sort-information.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    PreventCharacterDirective,
    RemoveEmptyNumberDirective,
    TranslatePipe,
    IonCard,
    IonItem,
    IonButton,
    IonIcon,
    IonInput,
    SuggestionListComponent,
  ],
})
export class BeanSortInformationComponent {
  private readonly beanStore = inject(BeanStore);
  private readonly destroyRef = inject(DestroyRef);

  public readonly data = input.required<Bean | GreenBean>();

  /** A form per variety, in the order of the varieties of the bean. */
  public readonly form = new FormArray<VarietyForm>([]);

  private readonly settings = inject(SettingsStore).settings;
  protected readonly fields = computed(
    () => this.settings().bean_manage_parameters,
  );
  /** A green bean has no mix, so it is never a blend. */
  protected readonly blend = computed(() => {
    const data = this.data();
    return 'beanMix' in data && isBlend(data);
  });

  public readonly storedValues = Object.fromEntries(
    SUGGESTED_FIELDS.map((field) => [
      field,
      () => storedVarietyValues(this.beanStore.entries(), field),
    ]),
  ) as Record<SuggestedField, () => string[]>;

  constructor() {
    addIcons({ copyOutline, closeOutline });
    effect(() => {
      this.form.clear({ emitEvent: false });
      for (const information of this.data().bean_information ?? []) {
        this.form.push(this.varietyForm(information), { emitEvent: false });
      }
    });
  }

  public addAnotherSort(): void {
    this.add({} as IBeanInformation);
  }

  public deleteSortInformation(index: number): void {
    this.data().bean_information.splice(index, 1);
    this.form.removeAt(index);
  }

  public copyInformation(index: number): void {
    this.add(structuredClone(this.data().bean_information[index]));
  }

  private add(information: IBeanInformation): void {
    this.data().bean_information.push(information);
    this.form.push(this.varietyForm(information));
  }

  private varietyForm(information: IBeanInformation): VarietyForm {
    return mirroredForm(
      () => information,
      FIELDS,
      this.destroyRef,
      information,
    );
  }
}
