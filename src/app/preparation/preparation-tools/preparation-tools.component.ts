import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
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
  IonSearchbar,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  archiveOutline,
  arrowUndoOutline,
  chevronBackOutline,
  ellipsisHorizontal,
  pencilOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import {
  ActionSheetComponent,
  sheetGroupsOf,
} from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { SEARCH_FROM } from '../../../data/search';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { IPreparationTool } from '../../../interfaces/preparation/iPreparationTool';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  PreparationRole,
  toolMenu,
} from '../../../stores/preparations/preparation-action-rules';
import { PreparationActionRunner } from '../../../stores/preparations/preparation-action-runner';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import {
  toolsMatching,
  toolUses,
} from '../../../stores/preparations/preparation-rules';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../../stores/preparations/preparation.store';
import { PreparationSortToolsComponent } from '../preparation-sort-tools/preparation-sort-tools.component';

type Tool = DeepReadonly<IPreparationTool>;

/**
 * "Accessories" of a stored method (V4 K09): its accessories with their
 * brews, the archived ones behind a row, their order, and a new one; from 9
 * accessories on a search, which finds them in every state. A row
 * opens the sheet that renames its accessory; its "More" also archives,
 * brings back or deletes it, with Undo. All of it is stored at once.
 */
@Component({
  selector: 'app-preparation-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    PluralKeyPipe,
    SearchbarNameDirective,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonSearchbar,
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
  private readonly uiToast = inject(UIToast);
  private readonly runner = inject(PreparationActionRunner);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public static readonly COMPONENT_ID = 'preparation-tools';

  /** The stored method whose accessories are shown. */
  public readonly uuid = input.required<string>();

  protected readonly archiveOpen = signal(false);
  protected readonly query = signal('');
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
    (this.preparation()?.tools ?? [])
      .filter((tool) => !this.runner.hidden().has(tool.config.uuid))
      .map((tool) => {
        const count = this.uses().get(tool.config.uuid) ?? 0;
        const brews = this.translate.instant(
          pluralKey(
            'PREPARATION_FORM_TOOLS_PAGE_BREWS',
            count,
            this.translate.getCurrentLang() ?? 'en',
          ),
          { count },
        ) as string;
        return {
          tool,
          name: tool.name,
          brews,
          say: this.translate.instant('PREPARATION_FORM_TOOLS_PAGE_ROW', {
            name: tool.name,
            brews,
          }) as string,
          more: this.translate.instant('A11Y.OPTIONS_FOR', {
            name: tool.name,
          }) as string,
        };
      }),
  );
  protected readonly searchable = computed(
    () => this.rows().length >= SEARCH_FROM,
  );
  protected readonly searchText = computed(() =>
    this.searchable() ? this.query().trim() : '',
  );
  /** The rows found; while searching the archived hits show as well. */
  protected readonly found = computed(() =>
    toolsMatching(this.rows(), this.searchText()),
  );
  protected readonly archiveShown = computed(
    () => this.archiveOpen() || this.searchText() !== '',
  );
  protected readonly current = computed(() =>
    this.found().filter((row) => !row.tool.archived),
  );
  protected readonly archived = computed(() =>
    this.found().filter((row) => row.tool.archived),
  );

  public constructor() {
    addIcons({
      add,
      archiveOutline,
      arrowUndoOutline,
      chevronBackOutline,
      ellipsisHorizontal,
      pencilOutline,
      trashOutline,
    });
    announceHits(
      () => this.query(),
      () => {
        const query = this.searchText();
        if (query === '') {
          return undefined;
        }
        const count = this.found().length;
        return count === 0
          ? (this.translate.instant('PREPARATION_FORM_TOOLS_SEARCH_NONE', {
              query,
            }) as string)
          : hitsText(this.translate, count);
      },
    );
  }

  protected async back(): Promise<void> {
    await this.hostModal?.dismiss(undefined, 'closed');
  }

  /** The sheet of "…" on a row, and the entry chosen carried out. */
  protected async more(tool: Tool): Promise<void> {
    const role = await ActionSheetComponent.pick(this.modalController, {
      id: 'preparation-tool-actions',
      title: tool.name,
      groups: signal(sheetGroupsOf(toolMenu(tool), String)),
      tablet: this.tabletLayout.tablet(),
    });
    const uuid = this.uuid();
    switch (role as PreparationRole | undefined) {
      case PREPARATION_ACTION.EDIT:
        await this.edit(tool);
        break;
      case PREPARATION_ACTION.ARCHIVE:
      case 'UNARCHIVE':
        if (await this.runner.archiveTool(uuid, tool, role !== 'UNARCHIVE')) {
          this.focusTitle();
        }
        break;
      case PREPARATION_ACTION.DELETE:
        await this.runner.deleteTool(
          uuid,
          tool,
          () => this.uses().get(tool.config.uuid) ?? 0,
          (brews) => this.askDelete(tool, brews),
        );
        this.focusTitle();
        break;
      default:
        break;
    }
  }

  private askDelete(tool: Tool, brews: number) {
    return DeleteSheetComponent.ask(
      this.modalController,
      this.translate,
      this.tabletLayout.tablet(),
      {
        brews,
        deletePlural: 'PREPARATION_TOOL_DELETE_SHEET_DELETE',
        titlePlural: 'PREPARATION_TOOL_DELETE_SHEET_TITLE',
        textPlural: 'PREPARATION_TOOL_DELETE_SHEET_TEXT',
        params: { name: tool.name, seconds: this.uiToast.undoSeconds() },
        archived: tool.archived,
      },
    );
  }

  /** The row that had the focus is gone; the title of the page takes it. */
  private focusTitle(): void {
    this.host.nativeElement
      .querySelector<HTMLElement>('[role="heading"]')
      ?.focus();
  }

  protected async edit(tool: Tool): Promise<void> {
    const preparation = this.preparation();
    if (preparation) {
      await this.uiPreparationHelper.editPreparationTool(
        toLegacyPreparation(preparation),
        structuredClone(tool),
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
