import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem, IonTitle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { LIST_VIEW_ROWS } from '../../../stores/brews/brew-field-rows-rules';
import { BrewParameterSwitchesComponent } from '../brew-parameter-switches/brew-parameter-switches.component';
import {
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';

@Component({
  selector: 'list-view-custom-parameter',
  templateUrl: './list-view-custom-parameter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonCard,
    IonItem,
    IonCheckbox,
    ControlDescriptionDirective,
    IonTitle,
    BrewParameterSwitchesComponent,
  ],
})
export class ListViewCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  protected readonly rows = LIST_VIEW_ROWS;

  protected toggleBeanAge(value: boolean): void {
    void this.editor.toggle(
      this.data(),
      'visible_list_view_parameters',
      'bean_age_by_brew_date',
      value,
    );
  }
}
