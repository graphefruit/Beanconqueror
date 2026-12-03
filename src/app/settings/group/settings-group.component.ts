import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';

import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { SettingsGroup } from '../../../stores/settings/settings-registry';
import { InfoHelpComponent } from '../../info/info-help.component';
import { DataBackupComponent } from '../../profile/data/data-backup.component';
import { DevicesOverviewComponent } from '../../profile/devices/devices-overview.component';
import { SettingsAiComponent } from '../sections/settings-ai.component';
import { SettingsArchiveComponent } from '../sections/settings-archive.component';
import { SettingsFeaturesComponent } from '../sections/settings-features.component';
import { SettingsGeneralComponent } from '../sections/settings-general.component';
import { SettingsHapticComponent } from '../sections/settings-haptic.component';
import { SettingsSectionsComponent } from '../sections/settings-sections.component';
import { SettingsSpeechComponent } from '../sections/settings-speech.component';
import { SettingsStatisticsComponent } from '../sections/settings-statistics.component';
import { SettingsVisualizerComponent } from '../sections/settings-visualizer.component';
import { SettingsWebhookComponent } from '../sections/settings-webhook.component';

/**
 * The sections of one settings group of the profile hub, as a page of its own
 * on phones and beside the hub on wide tablets.
 */
@Component({
  selector: 'app-settings-group',
  templateUrl: './settings-group.component.html',
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataBackupComponent,
    DevicesOverviewComponent,
    InfoHelpComponent,
    SettingsAiComponent,
    SettingsArchiveComponent,
    SettingsFeaturesComponent,
    SettingsGeneralComponent,
    SettingsHapticComponent,
    SettingsSectionsComponent,
    SettingsSpeechComponent,
    SettingsStatisticsComponent,
    SettingsVisualizerComponent,
    SettingsWebhookComponent,
  ],
})
export class SettingsGroupComponent {
  public readonly group = input.required<SettingsGroup>();
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly speechAvailable = inject(TextToSpeechService).available;
}
