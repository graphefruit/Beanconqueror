import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';

import {
  IonBackButton,
  IonCard,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  helpBuoyOutline,
  informationCircleOutline,
} from 'ionicons/icons';

import { App } from '@capacitor/app';
import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { UILog } from '../../../services/uiLog';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'about',
  templateUrl: './about.component.html',
  styleUrls: ['./about.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    IonCard,
    IonItem,
    IonIcon,
    HeaderComponent,
  ],
})
export class AboutComponent implements OnInit {
  private readonly platform = inject(Platform);
  private readonly uiLog = inject(UILog);
  private readonly settings = inject(SettingsStore).settings;

  /** Empty while no version is known, as in the browser. */
  public readonly version = signal('');
  public readonly analyticsEnabled = computed(
    () => this.settings().matomo_analytics,
  );
  public readonly analyticsId = computed(
    () => this.settings().matomo_analytics_id,
  );

  constructor() {
    addIcons({ informationCircleOutline, analyticsOutline, helpBuoyOutline });
  }

  public async ngOnInit(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      return;
    }
    try {
      this.version.set((await App.getInfo()).version);
    } catch (error) {
      this.uiLog.error('About: reading the app version failed', error);
    }
  }
}
