import { computed, inject, signal, Signal } from '@angular/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { ISettings } from '../../interfaces/settings/iSettings';
import { UIAlert } from '../../services/uiAlert';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  SettingsChange,
  SettingsCommands,
} from '../../stores/settings/settings-commands';
import { SettingsPatch, withPatch } from '../../stores/settings/settings-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

/**
 * What a section of the settings page shows and changes. A change shows at
 * once and stays shown while it is saved, so a field keeps what is typed
 * after it while an earlier value is still being saved. When saving fails,
 * the user is told and the stored value shows again.
 *
 * Built in the injection context of the section.
 */
export class SettingsEditor {
  private readonly commands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly pending = signal<readonly { patch: SettingsPatch }[]>([]);

  public readonly settings: Signal<DeepReadonly<ISettings>>;

  public constructor() {
    const stored = inject(SettingsStore).settings;
    this.settings = computed(() =>
      this.pending().reduce(
        (shown, { patch }) => withPatch(shown, patch),
        stored(),
      ),
    );
  }

  /**
   * Resolves whether `change` was saved. A function shows its patch from the
   * settings as shown and stores it from the settings as they are then.
   */
  public async change(change: SettingsChange): Promise<boolean> {
    const patch =
      typeof change === 'function' ? change(this.settings()) : change;
    const entry = { patch };
    this.pending.update((pending) => [...pending, entry]);
    // Before a message on a failure, so that it shows the stored value.
    const shown = () =>
      this.pending.update((pending) =>
        pending.filter((each) => each !== entry),
      );
    return storedOrReported(this.uiAlert, () =>
      this.commands.change(change).finally(shown),
    );
  }
}
