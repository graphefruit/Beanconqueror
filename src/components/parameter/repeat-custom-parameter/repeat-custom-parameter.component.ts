import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCard, IonCheckbox, IonItem, IonTitle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import {
  BrewParameters,
  BrewParameterSection,
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

@Component({
  selector: 'repeat-custom-parameter',
  templateUrl: './repeat-custom-parameter.component.html',
  styleUrls: ['./repeat-custom-parameter.component.scss'],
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
export class RepeatCustomParameterComponent {
  public readonly data = input.required<CustomParameters>();

  private readonly editor = new CustomParameterEditor();
  protected readonly isPreparation = computed(
    () => this.data() instanceof Preparation,
  );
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
