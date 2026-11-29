import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCheckbox,
  IonItem,
  IonTitle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SettingsEditor } from '../../settings/settings-editor';
import {
  BEAN_PARAMETER_KEYS,
  beanParameterCards,
  BeanParameterKey,
  beanParameterPatch,
  BeanParameterSegment,
  BeanParameterSetting,
} from '../bean-parameter-fields';

/**
 * The switches of the bean parameters of `setting` in the tab `segment`.
 * Each switch is stored at once; when that fails, the user is told and the
 * stored value shows again.
 */
@Component({
  selector: 'app-bean-parameter-fields',
  templateUrl: './bean-parameter-fields.component.html',
  // The cards lay out as children of the page's panel.
  styles: ':host { display: contents; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    IonCard,
    IonCardContent,
    IonCheckbox,
    IonItem,
    IonTitle,
  ],
})
export class BeanParameterFieldsComponent {
  public readonly setting = input.required<BeanParameterSetting>();
  public readonly segment = input.required<BeanParameterSegment>();

  private readonly editor = new SettingsEditor();
  private readonly parameters = computed(
    () => this.editor.settings()[this.setting()],
  );

  protected readonly form = new FormGroup(
    Object.fromEntries(
      BEAN_PARAMETER_KEYS.map((key) => [
        key,
        new FormControl(false, { nonNullable: true }),
      ]),
    ) as Record<BeanParameterKey, FormControl<boolean>>,
  );
  protected readonly cards = computed(() => beanParameterCards(this.setting()));
  protected readonly sortShown = computed(
    () => this.parameters().bean_information,
  );

  public constructor() {
    effect(() => {
      this.form.reset(this.parameters(), { emitEvent: false });
    });
    for (const key of BEAN_PARAMETER_KEYS) {
      this.form.controls[key].valueChanges
        .pipe(takeUntilDestroyed())
        .subscribe((value) => {
          void this.editor.change(
            beanParameterPatch(this.setting(), key, value),
          );
        });
    }
  }
}
