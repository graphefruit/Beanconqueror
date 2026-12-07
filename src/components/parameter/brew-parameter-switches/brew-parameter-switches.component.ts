import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import {
  BrewParameterRows,
  brewParameterRows,
} from '../../../stores/brews/brew-field-rows-rules';
import {
  BrewParameters,
  BrewParameterSection,
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

/**
 * The switches of one set of brew parameters, one per field in the order of
 * the brew form, without sections.
 */
@Component({
  selector: 'brew-parameter-switches',
  templateUrl: './brew-parameter-switches.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonCard,
    IonItem,
    IonCheckbox,
    ControlDescriptionDirective,
  ],
})
export class BrewParameterSwitchesComponent {
  public readonly data = input.required<CustomParameters>();
  public readonly section = input.required<BrewParameterSection>();
  /** The fields to offer, each with how it is shown. */
  public readonly rows = input.required<BrewParameterRows>();

  private readonly editor = new CustomParameterEditor();
  protected readonly shown = computed(() =>
    brewParameterRows(
      this.data().brew_order,
      this.rows(),
      isBrewQuantityFixed(this.data()),
    ),
  );
  protected readonly values = computed(
    () =>
      this.data()[this.section()] as unknown as Readonly<
        Record<string, boolean>
      >,
  );

  public toggle(key: BrewOrderField, value: boolean): void {
    void this.editor.toggle(
      this.data(),
      this.section(),
      // Each set the rows of a tab come from has the field.
      key as keyof BrewParameters[BrewParameterSection],
      value,
    );
  }
}
