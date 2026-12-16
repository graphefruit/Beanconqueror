import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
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
import { DeviceState } from '../../../stores/devices/device-state';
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
  private readonly deviceState = inject(DeviceState);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;

  /** Only such a scale has the graphs of the second weight. */
  protected readonly scaleWeighsTwice = computed(
    () => this.deviceState.scale()?.supportsTwoWeights === true,
  );
}
