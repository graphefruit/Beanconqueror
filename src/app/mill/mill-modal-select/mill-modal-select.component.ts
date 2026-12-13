import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonSearchbar,
  IonTitle,
  IonToolbar,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import {
  burrChoices,
  burrIdOfBrew,
  burrLabel,
  BurrMill,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf, shownGrind } from '../../../stores/mills/grind-scale';
import { withoutMerged } from '../../../stores/mills/merge-rules';
import { millPickSubline } from '../../../stores/mills/mill-card-rules';
import {
  MillChoice,
  millChoices,
  millPickSections,
  millsUsedWith,
} from '../../../stores/mills/mill-rules';
import { MillStore } from '../../../stores/mills/mill.store';

/** An ion-radio, which is a plain element until Ionic has loaded it. */
interface TabbableRadio extends HTMLElement {
  readonly value?: unknown;
  setButtonTabindex?: (value: number) => Promise<void>;
}

/**
 * "Choose grinder" (V4 K10 frame 16): the grinders last used with the method
 * on top, below all others by use, a search from 9 grinders on, no tabs. One
 * grinder is chosen by its row, in the brew form one row per active burrs;
 * several are ticked and chosen with "Choose", the archive as a section.
 */
@Component({
  selector: 'mill-modal-select',
  templateUrl: './mill-modal-select.component.html',
  styleUrls: ['./mill-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    FormsModule,
    NgTemplateOutlet,
    AsyncImageComponent,
    SearchbarNameDirective,
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonTitle,
    IonIcon,
    IonContent,
    IonSearchbar,
    IonRadioGroup,
    IonList,
    IonItem,
    IonCheckbox,
    IonRadio,
    IonFooter,
    IonButton,
  ],
})
export class MillModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly millStore = inject(MillStore);
  private readonly brewUsageStore = inject(BrewUsageStore);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public static COMPONENT_ID = 'mill-modal-select';

  // Set by the mill overlay directive through the modal's componentProps.
  public readonly multiple = input<boolean>(false);
  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input<boolean>(false);
  /** The brew form: a grinder with two active burrs or more is a row per burrs. */
  public readonly withBurrs = input<boolean>(false);
  public readonly selectedBurr = input<string | undefined>(undefined);
  /** An edited brew: its burrs stay offered and chosen, even when archived. */
  public readonly keepsBurr = input<boolean>(false);
  /** The brew form: the method, whose grinders are offered first. */
  public readonly preparationId = input<string | undefined>(undefined);

  public readonly query = signal('');
  /** The ticked grinders by uuid, when several can be chosen. */
  public readonly multipleSelection = linkedSignal<Record<string, boolean>>(
    () => Object.fromEntries(this.selectedValues().map((uuid) => [uuid, true])),
  );
  /**
   * The chosen grinder, when one can be chosen; `grinder|burrs` for a row of
   * burrs.
   */
  public readonly radioSelection = linkedSignal<string | undefined>(() =>
    this.startRow(),
  );

  private readonly choices = computed(() =>
    millChoices(
      withoutMerged(this.millStore.entries()),
      this.brewUsageStore.byMill(),
    ),
  );
  /** The grinders of the brews of the method, with their last use there. */
  private readonly recent = computed(() => {
    const preparation = this.preparationId();
    return preparation
      ? millsUsedWith(
          this.brewUsageStore.storedBrewsOf(
            'method_of_preparation',
            preparation,
          ),
        )
      : new Map<string, number>();
  });
  public readonly sections = computed(() =>
    millPickSections(this.choices(), this.recent(), {
      multiple: this.multiple(),
      showArchive: this.showFinished(),
      selected: this.selectedValues(),
      query: this.query(),
    }),
  );
  /** The sections shown, titled once there are two. */
  public readonly groups = computed(() => {
    const { recent, all, archive } = this.sections();
    const groups = [
      { title: 'PREPARATION_FORM_TOOLS_RECENT', choices: recent },
      { title: 'PREPARATION_FORM_TOOLS_ALL', choices: all },
      { title: 'TAB_ARCHIVE', choices: archive },
    ]
      .filter((group) => group.choices.length > 0)
      .map((group) => ({
        title: group.title,
        choices: group.choices.map((choice) => this.burrRows(choice)),
      }));
    return groups.length > 1
      ? groups
      : groups.map((group) => ({ ...group, title: '' }));
  });
  private readonly offered = computed(() =>
    this.groups().flatMap((group) => group.choices),
  );
  protected readonly searching = computed(
    () => this.sections().searchable && this.query().trim() !== '',
  );

  /** The rows of the burrs of a grinder, in the brew form from two on. */
  private burrRows<C extends MillChoice<BurrMill & { readonly name: string }>>(
    choice: C,
  ) {
    return {
      ...choice,
      subline: this.subline(choice.mill),
      burrs:
        this.withBurrs() && !this.multiple()
          ? burrChoices(
              choice.mill,
              this.brewUsageStore.storedBrewsOf(
                'mill',
                choice.mill.config.uuid,
              ),
              this.keptBurr(choice.mill),
            ).map((burr) => ({
              ...burr,
              lastGrind: shownGrind(
                burr.lastGrind,
                grindScaleOf(choice.mill),
                this.translate.getCurrentLang() ?? 'en',
              ),
              key: `${choice.mill.config.uuid}|${burr.burr}`,
              label: burr.archived
                ? (this.translate.instant('MILL_BURR_ARCHIVED_ROW', {
                    label: burrLabel(choice.mill.name, burr.name),
                  }) as string)
                : burrLabel(choice.mill.name, burr.name),
            }))
          : [],
    };
  }

  /** "Hand grinder · Clicks · 84 brews". */
  private subline(mill: BurrMill & Parameters<typeof millPickSubline>[0]) {
    const language = this.translate.getCurrentLang() ?? 'en';
    return millPickSubline(
      mill,
      this.brewUsageStore.byMill().get(mill.config.uuid)?.brews ?? 0,
      (key) => this.translate.instant(key) as string,
      (brews) =>
        this.translate.instant(
          countKey('PREPARATION_LIST_BREWS', brews, language).key,
          {
            count: numberText(brews, language, { max: 0 }),
          },
        ) as string,
    );
  }

  /** A new grinder, chosen once it is saved; ticked among several. */
  protected async addNew(): Promise<void> {
    const before = new Set(
      this.millStore.entries().map((mill) => mill.config.uuid),
    );
    await this.uiMillHelper.addMill();
    const added = this.millStore
      .entries()
      .find((mill) => !before.has(mill.config.uuid));
    if (!added) {
      return;
    }
    if (this.multiple()) {
      this.tick(added.config.uuid, true);
      return;
    }
    this.radioSelection.set(added.config.uuid);
    this.choose();
  }

  private keptBurr(mill: BurrMill): string | undefined {
    return this.keepsBurr() && this.selectedValues()[0] === mill.config.uuid
      ? burrIdOfBrew(mill, { mill_burr: this.selectedBurr() })
      : undefined;
  }

  private startRow(): string | undefined {
    const uuid = this.selectedValues()[0];
    const choice = this.offered().find(
      (offered) => offered.mill.config.uuid === uuid,
    );
    if (!choice || choice.burrs.length === 0) {
      return uuid;
    }
    const burr =
      choice.burrs.find(
        (row) =>
          row.burr === (this.keptBurr(choice.mill) ?? this.selectedBurr()),
      ) ??
      choice.burrs.find((row) => row.installed) ??
      choice.burrs[0];
    return burr.key;
  }

  public constructor() {
    addIcons({ add, closeOutline });
    announceHits(
      () => this.query(),
      () => {
        if (!this.searching()) {
          return undefined;
        }
        const count = this.offered().length;
        const query = this.query().trim();
        return count === 0
          ? (this.translate.instant('MILL_SEARCH_NONE', { query }) as string)
          : hitsText(this.translate, count);
      },
    );
    // Ionic picks the radio that takes Tab only when the value changes, so a
    // search hiding the chosen row would leave no row in the tab order.
    afterRenderEffect(() => {
      this.groups();
      const chosen = this.radioSelection();
      const radios = [
        ...this.host.nativeElement.querySelectorAll<TabbableRadio>(
          'ion-radio-group ion-radio',
        ),
      ];
      const tabbed =
        radios.find((radio) => radio.value === chosen) ?? radios[0];
      for (const radio of radios) {
        void radio.setButtonTabindex?.(radio === tabbed ? 0 : -1);
      }
    });
  }

  /** Ionic calls it once the sheet is shown: the chosen row is in sight. */
  public ionViewDidEnter(): void {
    this.host.nativeElement
      .querySelector('ion-item.chosen')
      ?.scrollIntoView({ block: 'nearest' });
  }

  public tick(uuid: string, ticked: boolean): void {
    this.multipleSelection.update((selection) => ({
      ...selection,
      [uuid]: ticked,
    }));
  }

  public choose(): void {
    const mills = this.millStore.entries();
    let chosen: typeof mills;
    if (this.multiple()) {
      const selection = this.multipleSelection();
      // By name, as the brew filter used to leave the shared legacy list
      // sorted; never in the order of the taps.
      chosen = mills
        .filter((mill) => selection[mill.config.uuid] === true)
        .sort((a, b) => a.name.localeCompare(b.name));
    } else {
      const [uuid, burrUuid] = (this.radioSelection() ?? '').split('|');
      chosen = mills.filter((mill) => mill.config.uuid === uuid);
      if (chosen.length === 0) {
        return;
      }
      const burr = this.offered()
        .find((choice) => choice.mill.config.uuid === uuid)
        ?.burrs.find((row) => row.burr === burrUuid);
      if (burr) {
        void this.modalController.dismiss(
          {
            selected_values: [uuid],
            selected_text: burr.label,
            selected_burr: burr.burr,
          },
          undefined,
          MillModalSelectComponent.COMPONENT_ID,
        );
        return;
      }
    }
    void this.modalController.dismiss(
      {
        selected_values: chosen.map((mill) => mill.config.uuid),
        selected_text: chosen.map((mill) => mill.name).join(', '),
      },
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  }

  /** A tapped row chooses; an arrow key only moves the focus (V5 6.15). */
  protected pick(event: RadioGroupCustomEvent<string>): void {
    if (event.detail.event instanceof KeyboardEvent) {
      return;
    }
    this.radioSelection.set(event.detail.value);
    this.choose();
  }

  /**
   * A tap on the row chosen already changes nothing, so the group reports
   * no change; it chooses all the same. Runs before the group takes a tap.
   */
  protected retap(value: string): void {
    if (value === this.radioSelection()) {
      this.choose();
    }
  }

  /** The focus is on the row (ion-item), whose radio takes none. */
  protected pickByKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const radio =
      target?.closest('ion-radio') ??
      target?.closest('ion-item')?.querySelector('ion-radio');
    if (radio && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.radioSelection.set(radio.value as string);
      this.choose();
    }
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  }
}
