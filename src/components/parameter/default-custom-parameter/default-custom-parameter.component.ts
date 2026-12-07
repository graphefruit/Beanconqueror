import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { DEFAULT_ROWS } from '../../../stores/brews/brew-field-rows-rules';
import { BrewParameterSwitchesComponent } from '../brew-parameter-switches/brew-parameter-switches.component';
import {
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';

@Component({
  selector: 'default-custom-parameter',
  templateUrl: './default-custom-parameter.component.html',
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
export class DefaultCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  protected readonly rows = DEFAULT_ROWS;

  protected togglePreset(value: boolean): void {
    void this.editor.toggle(
      this.data(),
      'manage_parameters',
      'set_last_coffee_brew',
      value,
    );
  }
}
