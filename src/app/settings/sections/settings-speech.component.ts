import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonItem,
  IonLabel,
  IonRange,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { environment } from '../../../environments/environment';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import {
  offStepperPatch,
  offStepperStates,
} from '../../../stores/settings/settings-view-rules';
import { announceStep } from '../group/open-choice';
import { SaveOnReleaseDirective } from '../group/save-on-release.directive';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-speech',
  templateUrl: './settings-speech.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SaveOnReleaseDirective,
    FormsModule,
    DecimalPipe,
    TranslatePipe,
    ControlDescriptionDirective,
    RangeNameDirective,
    StepperComponent,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonItem,
    IonLabel,
    IonRange,
    IonIcon,
  ],
})
export class SettingsSpeechComponent {
  private readonly textToSpeech = inject(TextToSpeechService);

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly steppers = computed(() =>
    offStepperStates(this.settings()),
  );
  protected readonly offPatch = offStepperPatch;
  protected readonly announce = announceStep();
  /** The Android voice service takes about a second for every announcement. */
  protected readonly isAndroidSpeechHintShown = inject(Platform).is('android');
  /** Development builds keep pitch and rate to try the voice without a screen reader. */
  protected readonly isSpeechVoiceAdjustable = !environment.production;

  public constructor() {
    addIcons({ chevronForwardOutline });
  }

  protected testSpeak(): void {
    this.textToSpeech.speakInFull('182.5', '28', '1072', '1.2', '0.1', '203.5');
  }
}
