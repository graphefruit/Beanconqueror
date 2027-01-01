import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
} from '@angular/core';

import { IonItem, IonLabel, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { SectionField, sectionSwitch } from '../../../stores/profile-hub-rules';
import { SectionCardComponent } from '../group/section-card.component';
import { SettingsEditor } from '../settings-editor';

/** A section that can be switched on; title and description are translation keys. */
interface Section {
  /** The id of the switch in the settings registry. */
  id: string;
  field: SectionField;
  title: string;
  description: string;
}

const SECTIONS: Section[] = [
  {
    id: 'sections.roasting',
    field: 'show_roasting_section',
    title: 'NAV_ROASTING_SECTION',
    description: 'PROFILE_ROASTING_DESCRIPTION',
  },
  {
    id: 'sections.water',
    field: 'show_water_section',
    title: 'NAV_WATER_SECTION',
    description: 'PROFILE_WATER_DESCRIPTION',
  },
  {
    id: 'sections.graphs',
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
  selector: 'app-settings-sections',
  templateUrl: './settings-sections.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ControlDescriptionDirective,
    SectionCardComponent,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
  ],
})
export class SettingsSectionsComponent {
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly editor = new SettingsEditor();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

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
          this.preparationCommands.recordField('water'),
        );
      }
    } catch (error) {
      this.uiLog.error('Could not record the water for all methods', error);
    } finally {
      await this.uiAlert.hideLoadingSpinner();
      // The spinner took the focus from the switch.
      focusAfterRender(this.injector, () =>
        this.host.nativeElement.querySelector<HTMLElement>(
          '[id="sections.water"]',
        ),
      );
    }
  }
}
