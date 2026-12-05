import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  AlertController,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonModalToken,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, archiveOutline, chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';
import { UIAlert } from '../../../services/uiAlert';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { toolUses } from '../../../stores/preparations/preparation-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../../stores/preparations/preparation.store';
import { PreparationSortToolsComponent } from '../preparation-sort-tools/preparation-sort-tools.component';

/**
 * "Accessories" of a stored method (V4 K09): its accessories with their
 * brews, the archived ones behind a row, their order, and a new one. A row
 * opens the sheet of its accessory, which renames, archives or deletes it;
 * like the order and a new accessory, that is stored at once.
 */
@Component({
  selector: 'app-preparation-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonTitle,
    IonToolbar,
  ],
  templateUrl: './preparation-tools.component.html',
  styleUrl: './preparation-tools.component.scss',
})
export class PreparationToolsComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly modalController = inject(ModalController);
  private readonly alertController = inject(AlertController);
  private readonly translate = inject(TranslateService);
  private readonly preparations = inject(PreparationStore);
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly usage = inject(BrewUsageStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly uiAlert = inject(UIAlert);

  public static readonly COMPONENT_ID = 'preparation-tools';

  /** The stored method whose accessories are shown. */
  public readonly uuid = input.required<string>();

  protected readonly archiveOpen = signal(false);
  private readonly preparation = computed(() =>
    this.preparations
      .entries()
      .find((entry) => entry.config.uuid === this.uuid()),
  );
  private readonly uses = computed(() => {
    const preparation = this.preparation();
    return preparation
      ? toolUses(
          preparation,
          this.usage.storedBrewsOf('method_of_preparation', this.uuid()),
        )
      : new Map<string, number>();
  });
  private readonly rows = computed(() =>
    (this.preparation()?.tools ?? []).map((tool) => {
      const count = this.uses().get(tool.config.uuid) ?? 0;
      const brews = this.translate.instant(
        count === 1
          ? 'PREPARATION_FORM_TOOLS_PAGE_BREWS_ONE'
          : 'PREPARATION_FORM_TOOLS_PAGE_BREWS',
        { count },
      ) as string;
      return {
        tool,
        brews,
        say: this.translate.instant('PREPARATION_FORM_TOOLS_PAGE_ROW', {
          name: tool.name,
          brews,
        }) as string,
      };
    }),
  );
  protected readonly current = computed(() =>
    this.rows().filter((row) => !row.tool.archived),
  );
  protected readonly archived = computed(() =>
    this.rows().filter((row) => row.tool.archived),
  );

  public constructor() {
    addIcons({ add, archiveOutline, chevronBackOutline });
  }

  protected async back(): Promise<void> {
    await this.hostModal?.dismiss(undefined, 'closed');
  }

  protected async edit(tool: IPreparationTool): Promise<void> {
    const preparation = this.preparation();
    if (preparation) {
      await this.uiPreparationHelper.editPreparationTool(
        toLegacyPreparation(preparation),
        tool,
      );
    }
  }

  /** The order of all accessories, stored when its dialog closes. */
  protected async sort(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const legacy = toLegacyPreparation(preparation);
    const modal = await this.modalController.create({
      component: PreparationSortToolsComponent,
      id: PreparationSortToolsComponent.COMPONENT_ID,
      componentProps: { preparation: legacy },
    });
    await modal.present();
    await modal.onWillDismiss();
    const order = legacy.tools.map((tool) => tool.config.uuid);
    if (
      order.join() !== preparation.tools.map((tool) => tool.config.uuid).join()
    ) {
      await storedOrReported(this.uiAlert, () =>
        this.preparationCommands.edit({
          ...toLegacyPreparation(preparation),
          tools: legacy.tools,
        }),
      );
    }
  }

  protected async addTool(): Promise<void> {
    const alert = await this.alertController.create({
      header: this.translate.instant('PREPARATION_FORM_TOOLS_NEW') as string,
      inputs: [
        {
          name: 'name',
          type: 'text',
          attributes: {
            'aria-label': this.translate.instant('NAME') as string,
            autocapitalize: 'sentences',
          },
        },
      ],
      buttons: [
        { text: this.translate.instant('CANCEL') as string, role: 'cancel' },
        { text: this.translate.instant('SAVE') as string, role: 'confirm' },
      ],
    });
    await alert.present();
    const { data, role } = await alert.onWillDismiss<{
      values: { name: string };
    }>();
    const name = data?.values.name.trim() ?? '';
    if (role !== 'confirm' || name === '') {
      return;
    }
    await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveTool(this.uuid(), {
        name,
        archived: false,
        config: {
          uuid: crypto.randomUUID(),
          unix_timestamp: Math.floor(Date.now() / 1000),
        },
      }),
    );
  }
}
