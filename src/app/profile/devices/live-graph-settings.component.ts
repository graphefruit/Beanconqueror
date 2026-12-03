import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonItem, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { SettingsGraphColorsComponent } from '../../settings/sections/settings-graph-colors.component';
import { SettingsScaleGraphsComponent } from '../../settings/sections/settings-scale-graphs.component';
import { SettingsEditor } from '../../settings/settings-editor';

/**
 * The live graph of scale and pressure sensor. Maximising on timer start was
 * shown on both their tabs and is one setting; it is one row here.
 */
@Component({
  selector: 'app-live-graph-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [
    SectionTitleComponent,
    TranslatePipe,
    SettingsScaleGraphsComponent,
    SettingsGraphColorsComponent,
    IonList,
    IonItem,
    IonToggle,
  ],
  template: `
    <app-section-title>
      {{ 'DEVICES.SECTION.FULL_SCREEN' | translate }}
    </app-section-title>
    <ion-list class="bq-rows" inset>
      <ion-item>
        <ion-toggle
          id="scale.maximizeOnTimerStart"
          justify="space-between"
          [checked]="settings().bluetooth_scale_maximize_on_start_timer"
          [helperText]="'DEVICES.MAXIMIZE_APPLIES' | translate"
          (ionChange)="
            editor.change({
              bluetooth_scale_maximize_on_start_timer: $event.detail.checked,
            })
          "
        >
          {{ 'SMART_SCALE_MAXIMIZE_ON_START_TIMER' | translate }}
        </ion-toggle>
      </ion-item>
      <ion-item>
        <ion-toggle
          id="scale.hideValueCards"
          justify="space-between"
          [checked]="settings().maximize_hide_value_cards_on_maximize_screen"
          (ionChange)="
            editor.change({
              maximize_hide_value_cards_on_maximize_screen:
                $event.detail.checked,
            })
          "
        >
          {{ 'HIDE_VALUE_CARDS_ON_MAXIMIZED_SCREEN' | translate }}
        </ion-toggle>
      </ion-item>
    </ion-list>
    <div class="legacy">
      <app-settings-scale-graphs [scrolling]="scrolling()" />
      <app-settings-graph-colors />
    </div>
  `,
})
export class LiveGraphSettingsComponent {
  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
}
