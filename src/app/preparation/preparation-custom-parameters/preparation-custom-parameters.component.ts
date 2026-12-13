import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSegment,
  IonSegmentButton,
  IonToggle,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import { BrewFieldListComponent } from '../../../components/parameter/brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../../../components/parameter/brew-field-preview/brew-field-preview.component';
import {
  METHOD_FIELDS_DIALOG,
  MethodFieldsDialog,
} from '../../../components/parameter/custom-parameter-editor';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { orderForOwnFields } from '../../../stores/brews/brew-field-order-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'app-preparation-custom-parameters',
  templateUrl: './preparation-custom-parameters.component.html',
  host: { class: 'bq-page', '[class.bq-page--wide]': 'split()' },
  styles: `
    .segment {
      padding: var(--bq-space-2) var(--bq-gutter) 0;
    }

    /* As wide as the cards below it. */
    ion-segment {
      padding-inline: 0;
    }

    ion-segment-button {
      min-height: 44px;
    }

    /* At large text "Vorschau" is wider than its half: it breaks with a
       hyphen ("Vor-schau"), never inside a word without one, and is not cut
       off with "…" (Ionic's nowrap and ellipsis). */
    ion-segment-button ion-label {
      white-space: normal;
      text-overflow: clip;
      hyphens: auto;
      overflow-wrap: normal;
    }

    .side-by-side {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      align-items: start;
    }

    .side-by-side > section {
      border-inline-start: 1px solid var(--bq-border-card);
    }

    /* Each column keeps a readable width, in its middle; the switch with the list. */
    .side-by-side > div,
    .side-by-side app-brew-field-preview {
      width: 100%;
      display: block;
      max-width: 480px;
      margin-inline: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: METHOD_FIELDS_DIALOG,
      useExisting: forwardRef(() => PreparationCustomParametersComponent),
    },
  ],
  imports: [
    TabPanelDirective,
    FormsModule,
    NgTemplateOutlet,
    BrewFieldListComponent,
    BrewFieldPreviewComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    IonList,
    IonItem,
    IonToggle,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
})
export class PreparationCustomParametersComponent
  implements OnInit, MethodFieldsDialog
{
  private readonly modalController = inject(ModalController);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly settingsStore = inject(SettingsStore);
  protected readonly split = inject(TabletLayoutService).split;
  protected readonly template = this.settingsStore.settings;

  public static COMPONENT_ID = 'preparation-custom-parameters';
  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** A method being added: changed in place, stored by its form on "Save". */
  public readonly adding = input<Preparation>();
  /**
   * A copy of the dialog's own, which the tabs change and store field by
   * field; they need the model for its labels.
   */
  public data: Preparation = new Preparation();
  protected readonly segment = signal<'fields' | 'preview'>('fields');
  /** Counts the changes of the copy, for the preview. */
  protected readonly version = signal(0);

  public ngOnInit(): void {
    this.data = this.adding() ?? toLegacyPreparation(this.preparation());
  }

  protected changed(): void {
    this.version.update((version) => version + 1);
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      PreparationCustomParametersComponent.COMPONENT_ID,
    );
  }

  public async save(): Promise<void> {
    const order =
      this.data.use_custom_parameters &&
      orderForOwnFields(
        this.data.brew_order,
        this.settingsStore.settings().brew_order,
      );
    if (order) {
      Object.assign(this.data.brew_order, order);
    }
    if (this.adding()) {
      return;
    }
    await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveCustomParameters(this.data),
    );
  }
}
