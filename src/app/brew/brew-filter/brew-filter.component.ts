import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonSelect,
  IonSelectOption,
  IonToggle,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { SheetCloseButtonComponent } from '../../../components/sheet-close-button/sheet-close-button.component';
import { BeanOverlayDirective } from '../../../directive/bean-overlay.directive';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { MillOverlayDirective } from '../../../directive/mill-overlay.directive';
import { PreparationOverlayDirective } from '../../../directive/preparation-overlay.directive';
import { PreparationToolOverlayDirective } from '../../../directive/preparation-tool-overlay.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { WaterOverlayDirective } from '../../../directive/water-overlay.directive';
import { IBrewPageFilter } from '../../../interfaces/brew/iBrewPageFilter';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import {
  filterPressureProfiles,
  filterRatingMax,
  hasPreparationTools,
} from '../../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { toPlainData } from '../../../stores/core/read-only';
import { PreparationStore } from '../../../stores/preparations/preparation.store';

@Component({
  selector: 'brew-filter',
  templateUrl: './brew-filter.component.html',
  styleUrls: ['./brew-filter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ControlDescriptionDirective,
    FormsModule,
    PreparationOverlayDirective,
    PreparationToolOverlayDirective,
    BeanOverlayDirective,
    MillOverlayDirective,
    WaterOverlayDirective,
    TranslatePipe,
    ToFixedPipe,
    IonHeader,
    IonContent,
    IonItem,
    IonSelect,
    SelectLabelDirective,
    IonToggle,
    IonLabel,
    IonBadge,
    IonRange,
    RangeNameDirective,
    IonIcon,
    IonSelectOption,
    IonList,
    IonButton,
    SheetCloseButtonComponent,
  ],
})
export class BrewFilterComponent {
  private readonly modalController = inject(ModalController);
  private readonly brewList = inject(BrewListStore);
  private readonly preparations = inject(PreparationStore).entries;

  public static readonly COMPONENT_ID = 'brew-filter';
  public readonly settings: Settings = inject(UISettingsStorage).getSettings();

  public readonly segment = input('open');
  public readonly brew_filter = input.required<IBrewPageFilter>();
  public readonly hide_options = input<{ chart_data?: boolean }>();

  /** The filter as changed in the sheet so far. */
  public readonly filter = linkedSignal(() =>
    toPlainData<IBrewPageFilter>(this.brew_filter()),
  );

  protected readonly selectOptions = {
    cssClass: 'select-max-width',
  };
  protected readonly filterParameterActive = this.settings.show_water_section;
  protected readonly showChartData = computed(
    () => this.hide_options()?.chart_data !== true,
  );
  protected readonly profiles = computed(() =>
    filterPressureProfiles(this.brewList.rows()),
  );
  protected readonly maxBrewRating = computed(() =>
    filterRatingMax(
      this.brewList.segments(),
      this.segment(),
      this.settings.brew_rating,
    ),
  );
  protected readonly preparationToolsExist = computed(() =>
    hasPreparationTools(
      this.filter().method_of_preparation,
      this.preparations(),
    ),
  );

  public pinFormatter(value: unknown) {
    const parsedFloat = parseFloat(value as string);
    if (isNaN(parsedFloat)) {
      return `${0}`;
    }
    const newValue = +parsedFloat.toFixed(2);
    return `${newValue}`;
  }

  /** Sets one value of the filter. */
  public change<K extends keyof IBrewPageFilter>(
    key: K,
    value: IBrewPageFilter[K],
  ): void {
    this.filter.update((filter) => ({ ...filter, [key]: value }));
  }

  /** Other methods bring other tools, so the chosen tools are dropped. */
  public choosePreparations(uuids: string[]): void {
    this.filter.update((filter) => ({
      ...filter,
      method_of_preparation: uuids,
      method_of_preparation_tools: [],
    }));
  }

  public dismiss(): void {
    void this.modalController.dismiss({
      brew_filter: undefined,
    });
  }

  public useFilter() {
    void this.modalController.dismiss({
      brew_filter: toPlainData(this.filter()),
    });
  }

  public resetFilter() {
    void this.modalController.dismiss(
      {
        brew_filter: this.settings.GET_BREW_FILTER(),
      },
      undefined,
      BrewFilterComponent.COMPONENT_ID,
    );
  }
}
