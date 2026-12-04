import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCheckbox,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonItem,
  IonLabel,
  IonRadio,
  IonRadioGroup,
  IonRow,
  IonSegment,
  IonSegmentButton,
  IonThumbnail,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { FormatDatePipe } from '../../../pipes/formatDate';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import {
  burrChoices,
  burrIdOfBrew,
  burrLabel,
  BurrMill,
} from '../../../stores/mills/burr-rules';
import { millChoices, MillSegment } from '../../../stores/mills/mill-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

@Component({
  selector: 'mill-modal-select',
  templateUrl: './mill-modal-select.component.html',
  styleUrls: ['./mill-modal-select.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TabPanelDirective,
    FormsModule,
    NgTemplateOutlet,
    AsyncImageComponent,
    TranslatePipe,
    FormatDatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonRadioGroup,
    IonCard,
    IonItem,
    IonCheckbox,
    IonRadio,
    IonFooter,
    IonRow,
    IonCol,
    IonThumbnail,
    IonButton,
  ],
})
export class MillModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly millStore = inject(MillStore);
  private readonly brewUsageStore = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;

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

  public readonly segment = signal<MillSegment>('open');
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
    millChoices(this.millStore.entries(), this.brewUsageStore.byMill()),
  );
  public readonly openMills = computed(() =>
    this.choices().open.map((choice) => ({
      ...choice,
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
              key: `${choice.mill.config.uuid}|${burr.burr}`,
              label: burr.archived
                ? this.translate.instant('MILL_BURR_ARCHIVED_ROW', {
                    label: burrLabel(choice.mill.name, burr.name),
                  })
                : burrLabel(choice.mill.name, burr.name),
            }))
          : [],
    })),
  );
  public readonly archivedMills = computed(() => this.choices().archive);
  public readonly showArchive = computed(
    () => this.showFinished() === true && this.archivedMills().length > 0,
  );
  protected readonly dateFormat = computed(() => this.settings().date_format);

  private keptBurr(mill: BurrMill): string | undefined {
    return this.keepsBurr() && this.selectedValues()[0] === mill.config.uuid
      ? burrIdOfBrew(mill, { mill_burr: this.selectedBurr() })
      : undefined;
  }

  private startRow(): string | undefined {
    const uuid = this.selectedValues()[0];
    const choice = this.openMills().find(
      (open) => open.mill.config.uuid === uuid,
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
      const burr = this.openMills()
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

  public dismiss(): void {
    void this.modalController.dismiss(
      undefined,
      undefined,
      MillModalSelectComponent.COMPONENT_ID,
    );
  }
}
