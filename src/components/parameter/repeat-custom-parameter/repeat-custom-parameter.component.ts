import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { REPEAT_ROWS } from '../../../stores/brews/brew-field-rows-rules';
import { BrewParameterSwitchesComponent } from '../brew-parameter-switches/brew-parameter-switches.component';
import {
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';

@Component({
  selector: 'repeat-custom-parameter',
  templateUrl: './repeat-custom-parameter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonCard,
    IonItem,
    IonCheckbox,
    ControlDescriptionDirective,
    BrewParameterSwitchesComponent,
  ],
})
export class RepeatCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  protected readonly rows = REPEAT_ROWS;
  protected readonly isPreparation = computed(
    () => this.data() instanceof Preparation,
  );

  protected toggleRepeat(value: boolean): void {
    void this.editor.toggle(
      this.data(),
      'repeat_coffee_parameters',
      'repeat_coffee_active',
      value,
    );
  }
}
