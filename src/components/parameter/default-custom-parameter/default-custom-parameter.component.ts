import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem, IonTitle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import {
  BrewParameters,
  BrewParameterSection,
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

@Component({
  selector: 'default-custom-parameter',
  templateUrl: './default-custom-parameter.component.html',
  styleUrls: ['./default-custom-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    IonCard,
    IonItem,
    IonCheckbox,
    ControlDescriptionDirective,
    IonTitle,
  ],
})
export class DefaultCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  protected readonly brewQuantityDisabled = computed(() =>
    isBrewQuantityFixed(this.data()),
  );

  protected toggle<S extends BrewParameterSection>(
    section: S,
    key: keyof BrewParameters[S] & string,
    value: boolean,
  ): void {
    void this.editor.toggle(this.data(), section, key, value);
  }
}
