import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { MANAGE_ROWS } from '../../../stores/brews/brew-field-rows-rules';
import { BrewParameterSwitchesComponent } from '../brew-parameter-switches/brew-parameter-switches.component';
import { CustomParameters } from '../custom-parameter-editor';

@Component({
  selector: 'manage-custom-parameter',
  template: `<brew-parameter-switches
    [data]="data()"
    section="manage_parameters"
    [rows]="rows"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewParameterSwitchesComponent],
})
export class ManageCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  protected readonly rows = MANAGE_ROWS;
}
