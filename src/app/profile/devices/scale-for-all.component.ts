import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import {
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { ToFixedPipe } from '../../../pipes/toFixed';
import {
  offStepperPatch,
  offStepperStates,
  scaleTimerOnOpen,
  scaleTimerOnOpenPatch,
} from '../../../stores/settings/settings-view-rules';
import { announceStep } from '../../settings/group/open-choice';
import { SaveOnReleaseDirective } from '../../settings/group/save-on-release.directive';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { ProfilePane } from '../profile-pane';
import { DEVICES_PATH, liveGraphStateKey } from './devices';

/** What holds for every scale, by the moment it acts. */
@Component({
  selector: 'app-scale-for-all',
  templateUrl: './scale-for-all.component.html',
  styleUrl: './devices.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ControlDescriptionDirective,
    SaveOnReleaseDirective,
    SectionCardComponent,
    StepperComponent,
    RowLinkDirective,
    TranslatePipe,
    ToFixedPipe,
    RangeNameDirective,
    IonItem,
    IonLabel,
    IonList,
    IonRange,
    IonToggle,
  ],
})
export class ScaleForAllComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly steppers = computed(() =>
    offStepperStates(this.settings()),
  );
  protected readonly offPatch = offStepperPatch;
  protected readonly announce = announceStep();
  protected readonly timerOnOpen = computed(() =>
    scaleTimerOnOpen(this.settings()),
  );
  protected readonly timerOnOpenPatch = scaleTimerOnOpenPatch;
  protected readonly liveGraphLink = `${DEVICES_PATH}/live-graph`;
  /** Beside the hub on a wide tablet, the live graph opens there. */
  protected readonly pane = inject(ProfilePane, { optional: true });
  protected readonly liveGraphState = computed(() =>
    liveGraphStateKey(this.settings()),
  );
}
