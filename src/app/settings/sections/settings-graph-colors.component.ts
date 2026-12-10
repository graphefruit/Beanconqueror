import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { IGraphColors } from '../../../interfaces/settings/iGraphColors';
import { UIAlert } from '../../../services/uiAlert';
import { graphColorReset } from '../../../stores/settings/settings-rules';
import {
  SectionHeadingsDirective,
  SectionTitleComponent,
} from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

type Use = 'active' | 'reference';
type Theme = 'light' | 'dark';

const GRAPHS: readonly {
  /** The id of the colours in the settings registry. */
  id: string;
  key: keyof IGraphColors;
  title: string;
  sanremoOnly?: boolean;
}[] = [
  { id: 'graph.colorWeight', key: 'weight', title: 'BREW_FLOW_WEIGHT' },
  {
    id: 'graph.colorFlow',
    key: 'flowPerSecond',
    title: 'BREW_FLOW_WEIGHT_PER_SECOND',
  },
  {
    id: 'graph.colorRealtimeFlow',
    key: 'realtimeFlow',
    title: 'BREW_FLOW_WEIGHT_REALTIME',
  },
  { id: 'graph.colorPressure', key: 'pressure', title: 'BREW_PRESSURE_FLOW' },
  {
    id: 'graph.colorTemperature',
    key: 'temperature',
    title: 'BREW_TEMPERATURE_REALTIME',
  },
  {
    id: 'graph.colorWaterDispensed',
    key: 'waterDispensed',
    title: 'BREW_FLOW_WATER_DISPENSED_VOLUME',
    sanremoOnly: true,
  },
  {
    id: 'graph.colorWaterFlow',
    key: 'waterDispensedFlowSecond',
    title: 'BREW_FLOW_WATER_DISPENSED_REALTIME',
    sanremoOnly: true,
  },
];

const COLORS: readonly { use: Use; theme: Theme; title: string }[] = [
  { use: 'active', theme: 'light', title: 'GRAPH_ACTIVE_LIGHT_MODE' },
  { use: 'active', theme: 'dark', title: 'GRAPH_ACTIVE_DARK_MODE' },
  { use: 'reference', theme: 'light', title: 'GRAPH_REFERENCE_LIGHT_MODE' },
  { use: 'reference', theme: 'dark', title: 'GRAPH_REFERENCE_DARK_MODE' },
];

@Component({
  selector: 'app-settings-graph-colors',
  templateUrl: './settings-graph-colors.component.html',
  // Section title and rows are the building blocks of _bq-blocks.scss; the
  // graphs open in one card like a card of rows.
  styles: `
    :host {
      display: block;
    }
    .graph-colors {
      display: block;
      margin: 0 var(--bq-space-3);
      overflow: hidden;
      border: 1px solid var(--bq-border-card);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
    }
    ion-accordion {
      background: none;
    }
    ion-item[slot='header'] {
      --background: var(--bq-surface-card);
      --min-height: var(--bq-touch-target);
      --padding-start: var(--bq-space-4);
      --inner-padding-end: var(--bq-space-4);
    }
    .ion-accordion-toggle-icon {
      color: var(--bq-text-secondary);
    }
    ion-list.bq-rows {
      margin: 0;
      border: 0;
      border-radius: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    SectionHeadingsDirective,
    IonList,
    IonAccordionGroup,
    IonAccordion,
    IonItem,
    IonLabel,
    IonButton,
    IonIcon,
    IonInput,
  ],
})
export class SettingsGraphColorsComponent {
  private readonly uiAlert = inject(UIAlert);

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly graphs = GRAPHS;
  protected readonly colors = COLORS;

  public constructor() {
    addIcons({ refreshOutline });
  }

  /** Stored when the field is left, as a color picker changes it often. */
  protected changeColor(
    graph: keyof IGraphColors,
    use: Use,
    theme: Theme,
    event: Event,
  ): void {
    const color = String((event.target as HTMLIonInputElement).value ?? '');
    if (color !== this.settings().graph_colors[graph][use][theme]) {
      void this.editor.change({
        graph_colors: { [graph]: { [use]: { [theme]: color } } },
      });
    }
  }

  protected async resetColors(graph: keyof IGraphColors): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'SURE_QUESTION',
      undefined,
      true,
    );
    if (choice === 'YES') {
      await this.editor.change(
        graphColorReset(this.settings().graph_colors, graph),
      );
    }
  }
}
