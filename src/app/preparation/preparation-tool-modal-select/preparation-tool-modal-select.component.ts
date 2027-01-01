import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonCheckbox,
  IonContent,
  IonItem,
  IonList,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { archiveOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { foldForSearch } from '../../../components/ui/fold-section/fold-for-search';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { appText } from '../../../services/i18n/app-language';
import {
  toolChoices,
  toolsMatching,
} from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { selectionState, selectResult } from '../../equipment/selection-state';

/**
 * The accessories of a brew: those of its method, or of several, each with a box. The archived
 * ones are folded below the others, and open as soon as one of them is chosen; the search looks
 * into both. "Choose" closes the sheet with all that is ticked, "✕" changes nothing.
 */
@Component({
  selector: 'preparation-tool-modal-select',
  templateUrl: './preparation-tool-modal-select.component.html',
  styleUrl: './preparation-tool-modal-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    PluralKeyPipe,
    EmptyStateComponent,
    FoldSectionComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    IonCheckbox,
    IonContent,
    IonItem,
    IonList,
    IonSearchbar,
    SearchbarNameDirective,
  ],
})
export class PreparationToolModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly preparationStore = inject(PreparationStore);
  private readonly t = appText();

  public static readonly COMPONENT_ID = 'preparation-tool-modal-select';
  /** Made for a sheet, wherever it is opened. */
  public static readonly IS_SHEET = true;

  // The tools of one method, or of several.
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input<boolean>(false);
  public readonly preparationId = input<string | undefined>(undefined);
  public readonly preparationIds = input<readonly string[]>([]);

  private readonly searchField = viewChild(IonSearchbar);
  public readonly query = signal('');
  protected readonly searching = computed(() => this.query().trim() !== '');
  private readonly selection = selectionState(() => this.selectedValues());
  public readonly multipleSelection = this.selection.multipleSelection;
  public readonly tick = this.selection.tick;

  /** The stored methods asked for; one no longer stored is left out. */
  private readonly preparations = computed(() => {
    const id = this.preparationId();
    const entries = this.preparationStore.entries();
    return (id ? [id] : this.preparationIds()).flatMap((uuid) => {
      const found = entries.find(
        (preparation) => preparation.config.uuid === uuid,
      );
      return found ? [found] : [];
    });
  });
  private readonly tools = computed(() => toolChoices(this.preparations()));
  protected readonly openTools = computed(() =>
    toolsMatching(this.tools().open, this.query().trim()),
  );
  protected readonly archivedTools = computed(() =>
    this.showFinished()
      ? toolsMatching(this.tools().archive, this.query().trim())
      : [],
  );
  protected readonly archive = foldForSearch(this.searching, () =>
    this.tools().archive.some((tool) =>
      this.selectedValues().includes(tool.config.uuid),
    ),
  );
  protected readonly keys = computed((): SheetKey[] => [
    { press: 'choose', text: this.t('CHOOSE'), isMain: true },
  ]);

  public constructor() {
    const translate = inject(TranslateService);
    addIcons({ archiveOutline });
    announceHits(
      () => this.query(),
      () => {
        const count = this.openTools().length + this.archivedTools().length;
        // That nothing is found is said by the state that shows then.
        return this.searching() && count > 0
          ? hitsText(translate, count)
          : undefined;
      },
    );
  }

  protected resetSearch(): void {
    this.query.set('');
    void this.searchField()?.setFocus();
  }

  /** In the order of the tools, never in the order of the taps. */
  public choose(): void {
    void this.modalController.dismiss(
      selectResult(this.selection.ticked(this.tools().all)),
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      PreparationToolModalSelectComponent.COMPONENT_ID,
    );
  }
}
