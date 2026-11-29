import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonList,
  IonToggle,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { SectionField, sectionSwitch } from '../../../stores/profile-hub-rules';
import { SettingsEditor } from '../../settings/settings-editor';

/** A section that can be switched on; title and description are translation keys. */
interface Section {
  field: SectionField;
  title: string;
  description: string;
}

const SECTIONS: Section[] = [
  {
    field: 'show_roasting_section',
    title: 'NAV_ROASTING_SECTION',
    description: 'PROFILE_ROASTING_DESCRIPTION',
  },
  {
    field: 'show_water_section',
    title: 'NAV_WATER_SECTION',
    description: 'PROFILE_WATER_DESCRIPTION',
  },
  {
    field: 'show_graph_section',
    title: 'NAV_GRAPH_SECTION',
    description: 'PROFILE_GRAPHS_DESCRIPTION',
  },
];

/**
 * Switches the optional sections of the app on and off. Grinders are always
 * part of the app and have no switch.
 */
@Component({
  selector: 'app-sections',
  templateUrl: './sections.page.html',
  styleUrls: ['./sections.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonToggle,
  ],
})
export class SectionsPage {
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly editor = new SettingsEditor();

  public readonly sections = SECTIONS;
  public readonly settings = this.editor.settings;

  /**
   * With the water section on, brews record their water: in the general
   * parameters, saved with the switch, and in those of every preparation
   * method. A failed save is reported and shows the stored state again.
   */
  public async toggle(field: SectionField, on: boolean): Promise<void> {
    if (field !== 'show_water_section' || !on) {
      await this.editor.change(sectionSwitch(field, on));
      return;
    }
    await this.uiAlert.showLoadingSpinner();
    try {
      if (await this.editor.change(sectionSwitch(field, on))) {
        // The section stays on when a method fails; its water field can still
        // be switched on per method.
        await storedOrReported(this.uiAlert, () =>
          this.preparationCommands.recordWater(),
        );
      }
    } catch (error) {
      this.uiLog.error('Could not record the water for all methods', error);
    } finally {
      await this.uiAlert.hideLoadingSpinner();
    }
  }
}

export default SectionsPage;
