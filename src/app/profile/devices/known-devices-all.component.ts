import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { DEVICE_KINDS } from '../../../stores/settings/device-rules';
import { knownOfKind } from '../../../stores/settings/known-device-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { KnownDevicesComponent } from '../../settings/sections/known-devices.component';
import { DEVICE_KIND_TITLE } from './devices';

/**
 * The known devices of every kind on one page (K5-13): the list of each kind
 * as on its device page, headed by the kind; a kind without devices shows
 * nothing.
 */
@Component({
  selector: 'app-known-devices-all',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './devices.scss',
  imports: [SectionTitleComponent, TranslatePipe, KnownDevicesComponent],
  template: `
    <app-section-title>
      {{ 'DEVICES.SECTION.BLUETOOTH' | translate }}
    </app-section-title>
    @if (empty()) {
      <!-- Takes focus when the last known device was forgotten. -->
      <p class="note known-empty" tabindex="-1">
        {{ 'DEVICES.KNOWN_EMPTY' | translate }}
      </p>
    }
    @for (kind of kinds; track kind) {
      <div class="kind">
        <app-known-devices [kind]="kind" [heading]="titles[kind]" />
      </div>
    }
    <p class="note">{{ 'DEVICES.KNOWN_NOTE' | translate }}</p>
  `,
  styles: `
    .kind {
      padding: 0 var(--bq-space-4);
    }
  `,
})
export class KnownDevicesAllComponent {
  private readonly settings = inject(SettingsStore).settings;

  protected readonly kinds = DEVICE_KINDS;
  protected readonly titles = DEVICE_KIND_TITLE;
  protected readonly empty = computed(() => {
    const settings = this.settings();
    return DEVICE_KINDS.every(
      (kind) =>
        knownOfKind(settings.known_bluetooth_devices ?? [], kind, settings)
          .length === 0,
    );
  });
}
