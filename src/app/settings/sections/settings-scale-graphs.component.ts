import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCheckbox,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { hasTwoWeights } from '../../../stores/settings/second-weight-rules';
import { SaveOnReleaseDirective } from '../group/save-on-release.directive';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

/** Which graphs of the scale are shown and the ranges of their axes. */
@Component({
  selector: 'app-settings-scale-graphs',
  templateUrl: './settings-scale-graphs.component.html',
  // Section titles, cards and rows are the building blocks of _bq-blocks.scss.
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SaveOnReleaseDirective,
    FormsModule,
    TranslatePipe,
    ToFixedPipe,
    ControlDescriptionDirective,
    RangeNameDirective,
    SectionTitleComponent,
    IonList,
    IonItem,
    IonLabel,
    IonCheckbox,
    IonRange,
  ],
})
export class SettingsScaleGraphsComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;

  /** Offered before the scale is connected, so the choice can be made ahead of a brew. */
  protected readonly twoWeights = computed(() =>
    hasTwoWeights(this.settings()),
  );
}
