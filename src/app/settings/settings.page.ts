import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonLabel,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { TabPanelDirective } from '../../directive/tab-panel.directive';
import { TextToSpeechService } from '../../services/textToSpeech/text-to-speech.service';
import { SettingsAiComponent } from './sections/settings-ai.component';
import { SettingsArchiveComponent } from './sections/settings-archive.component';
import { SettingsDataComponent } from './sections/settings-data.component';
import { SettingsFeaturesComponent } from './sections/settings-features.component';
import { SettingsGeneralComponent } from './sections/settings-general.component';
import { SettingsGraphColorsComponent } from './sections/settings-graph-colors.component';
import { SettingsHapticComponent } from './sections/settings-haptic.component';
import { SettingsPressureComponent } from './sections/settings-pressure.component';
import { SettingsRefractometerComponent } from './sections/settings-refractometer.component';
import { SettingsScaleGraphsComponent } from './sections/settings-scale-graphs.component';
import { SettingsScaleComponent } from './sections/settings-scale.component';
import { SettingsSpeechComponent } from './sections/settings-speech.component';
import { SettingsStatisticsComponent } from './sections/settings-statistics.component';
import { SettingsTemperatureComponent } from './sections/settings-temperature.component';
import { SettingsVisualizerComponent } from './sections/settings-visualizer.component';
import { SettingsWebhookComponent } from './sections/settings-webhook.component';

@Component({
  selector: 'settings',
  templateUrl: './settings.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    SettingsDataComponent,
    SettingsGeneralComponent,
    SettingsFeaturesComponent,
    SettingsArchiveComponent,
    SettingsStatisticsComponent,
    SettingsVisualizerComponent,
    SettingsWebhookComponent,
    SettingsSpeechComponent,
    SettingsHapticComponent,
    SettingsAiComponent,
    SettingsScaleComponent,
    SettingsScaleGraphsComponent,
    SettingsGraphColorsComponent,
    SettingsPressureComponent,
    SettingsTemperatureComponent,
    SettingsRefractometerComponent,
  ],
})
export class SettingsPage {
  private readonly textToSpeech = inject(TextToSpeechService);

  public readonly isTextToSpeechSectionAvailable = this.textToSpeech.available;

  public readonly settings_segment = signal('general');

  /** Sliders take no touch while the page scrolls and shortly after. */
  public readonly isScrolling = signal(false);

  private scrollEndTimer: ReturnType<typeof setTimeout> | undefined;

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.scrollEndTimer));
  }

  public handleScrollStart(): void {
    clearTimeout(this.scrollEndTimer);
    this.isScrolling.set(true);
  }

  public handleScrollEnd(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrollEndTimer = setTimeout(() => {
      this.isScrolling.set(false);
    }, 1000);
  }
}

export default SettingsPage;
