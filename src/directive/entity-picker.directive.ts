import {
  Directive,
  DoCheck,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  ProviderToken,
  Type,
} from '@angular/core';
import { NgControl, NgModel } from '@angular/forms';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BeanModalSelectComponent } from '../app/beans/bean-modal-select/bean-modal-select.component';
import { MillModalSelectComponent } from '../app/mill/mill-modal-select/mill-modal-select.component';
import { PreparationModalSelectComponent } from '../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { PreparationToolModalSelectComponent } from '../app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component';
import { RoastingMachineModalSelectComponent } from '../app/roasting-section/roasting-machine/roasting-machine-modal-select/roasting-machine-modal-select.component';
import { WaterModalSelectComponent } from '../app/water-section/water/water-modal-select/water-modal-select.component';
import { AppEvent } from '../classes/appEvent/appEvent';
import { AppEventType } from '../enums/appEvent/appEvent';
import { EventQueueService } from '../services/queueService/queue-service.service';
import { UIBeanStorage } from '../services/uiBeanStorage';
import { UIMillStorage } from '../services/uiMillStorage';
import { UIPreparationStorage } from '../services/uiPreparationStorage';
import { UIRoastingMachineStorage } from '../services/uiRoastingMachineStorage';
import { UIWaterStorage } from '../services/uiWaterStorage';
import {
  burrChoices,
  burrIdOfBrew,
  burrLabel,
  BurrMill,
} from '../stores/mills/burr-rules';

export type EntityKind =
  | 'bean'
  | 'mill'
  | 'water'
  | 'preparation'
  | 'preparation-tool'
  | 'roasting-machine';

interface NamedEntry {
  name?: string;
}

interface ToolsEntry {
  tools?: readonly { name?: string; config?: { uuid?: string } }[];
}

interface ByUuid<T> {
  getByUUID(_uuid: string): T | undefined;
}

interface Picker {
  readonly chooser: Type<unknown> & { COMPONENT_ID: string };
  readonly storage: ProviderToken<ByUuid<NamedEntry & ToolsEntry>>;
}

/** A function, not a constant: some of these classes are still undefined while
 * an import cycle loads this module. */
function pickerOf(_kind: EntityKind): Picker {
  const pickers: Record<EntityKind, Picker> = {
    bean: { chooser: BeanModalSelectComponent, storage: UIBeanStorage },
    mill: { chooser: MillModalSelectComponent, storage: UIMillStorage },
    water: { chooser: WaterModalSelectComponent, storage: UIWaterStorage },
    preparation: {
      chooser: PreparationModalSelectComponent,
      storage: UIPreparationStorage,
    },
    'preparation-tool': {
      chooser: PreparationToolModalSelectComponent,
      storage: UIPreparationStorage,
    },
    'roasting-machine': {
      chooser: RoastingMachineModalSelectComponent,
      storage: UIRoastingMachineStorage,
    },
  };
  return pickers[_kind];
}

interface ChooserResult {
  selected_values: string[];
  /** The grinder chooser with burrs: the burrs of the chosen row. */
  selected_burr?: string;
}

type Selection = string | readonly string[] | null | undefined;

/**
 * Opens the chooser of one kind of entry instead of the native select and
 * shows the names of the chosen uuids in the field (`selectedText` of
 * `ion-select`).
 */
@Directive({
  selector: '[ngModel][appEntityPicker],[formControl][appEntityPicker]',
  host: { '(click)': 'open($event)' },
})
export class EntityPickerDirective implements DoCheck {
  private readonly control = inject(NgControl);
  private readonly modalController = inject(ModalController);
  private readonly el =
    inject<ElementRef<{ selectedText?: string }>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly appEntityPicker = input.required<EntityKind>();
  public readonly multiple = input<boolean>(false);
  public readonly showFinished = input<boolean>(true);
  /**
   * Tools: the method whose tools are offered. Grinders of the brew form:
   * the method whose grinders are offered first.
   */
  public readonly preparationId = input<string | undefined>(undefined);
  /** Tools: the methods whose tools are offered, when no single one is set. */
  public readonly preparationIds = input<readonly string[]>([]);
  /** Grinders: offer a row per burrs and take them back in `millBurr`. */
  public readonly withBurrs = input<boolean>(false);
  public readonly millBurr = model<string | undefined>(undefined);
  /** An edited brew keeps its burrs on offer, even archived ones. */
  public readonly keepsBurr = input<boolean>(false);

  private shownValue: Selection = undefined;
  private shownBurr: string | undefined = undefined;

  public async open(_event: Event): Promise<void> {
    _event.preventDefault();
    _event.stopImmediatePropagation();
    _event.stopPropagation();

    const value = this.value();
    const selectedValues =
      typeof value === 'string' ? [value] : value ? [...value] : [];
    const picker = pickerOf(this.appEntityPicker());
    const modal = await this.modalController.create({
      component: picker.chooser,
      componentProps: {
        multiple: this.multiple(),
        selectedValues,
        showFinished: this.showFinished(),
        ...(this.appEntityPicker() === 'preparation-tool'
          ? {
              preparationId: this.preparationId(),
              preparationIds: this.preparationIds(),
            }
          : {}),
        ...(this.burrsOffered()
          ? {
              withBurrs: true,
              selectedBurr: this.millBurr(),
              keepsBurr: this.keepsBurr(),
              preparationId: this.preparationId(),
            }
          : {}),
      },
      id: picker.chooser.COMPONENT_ID,
      showBackdrop: true,
    });
    await modal.present();
    const { data } = (await modal.onWillDismiss()) as { data?: ChooserResult };
    if (data === undefined) {
      return;
    }
    const chosen = this.multiple()
      ? data.selected_values
      : data.selected_values[0];
    if (this.burrsOffered()) {
      // Before the grinder, so whoever hears of the change finds both.
      this.millBurr.set(data.selected_burr);
    }
    this.control.control?.setValue(chosen);
    this.showNames(chosen);
    if (this.appEntityPicker() === 'preparation') {
      this.injector
        .get(EventQueueService)
        .dispatch(
          new AppEvent(AppEventType.PREPARATION_SELECTION_CHANGED, undefined),
        );
    }
  }

  public ngDoCheck(): void {
    const value = this.value();
    const burr = this.millBurr();
    if (value !== this.shownValue || burr !== this.shownBurr) {
      this.shownValue = value;
      this.shownBurr = burr;
      this.showNames(value);
    }
  }

  private burrsOffered(): boolean {
    return (
      this.appEntityPicker() === 'mill' && this.withBurrs() && !this.multiple()
    );
  }

  /** ngModel hands its value to the control only after a tick; read it at once. */
  private value(): Selection {
    return this.control instanceof NgModel
      ? (this.control.model as Selection)
      : (this.control.value as Selection);
  }

  private showNames(_value: Selection): void {
    if (!_value) {
      return;
    }
    const uuids = typeof _value === 'string' ? [_value] : _value;
    this.el.nativeElement.selectedText = uuids
      .map((uuid) => this.nameOf(uuid))
      .filter((name) => !!name)
      .join(', ');
  }

  private nameOf(_uuid: string): string {
    const storage = this.injector.get(pickerOf(this.appEntityPicker()).storage);
    if (this.appEntityPicker() === 'preparation-tool') {
      return this.toolName(storage, _uuid);
    }
    const entry = storage.getByUUID(_uuid);
    return (this.burrsOffered() && this.burrName(entry)) || (entry?.name ?? '');
  }

  /**
   * "Grinder – Burrs" while the grinder offers a choice of burrs, marked as
   * archived for the archived burrs an edited brew keeps. An edited brew
   * without burrs has the base burrs.
   */
  private burrName(_mill: NamedEntry | undefined): string {
    const mill = _mill as (BurrMill & NamedEntry) | undefined;
    if (!mill) {
      return '';
    }
    const kept = this.keepsBurr()
      ? burrIdOfBrew(mill, { mill_burr: this.millBurr() })
      : undefined;
    const burr = burrChoices(mill, [], kept).find(
      (_row) => _row.burr === (kept ?? this.millBurr()),
    );
    if (!burr) {
      return '';
    }
    const label = burrLabel(mill.name ?? '', burr.name);
    return burr.archived
      ? (this.injector
          .get(TranslateService)
          .instant('MILL_BURR_ARCHIVED_ROW', { label }) as string)
      : label;
  }

  private toolName(
    _storage: ByUuid<NamedEntry & ToolsEntry>,
    _uuid: string,
  ): string {
    const preparationId = this.preparationId();
    const methods = preparationId ? [preparationId] : this.preparationIds();
    for (const method of methods) {
      const tool = _storage
        .getByUUID(method)
        ?.tools?.find((_tool) => _tool.config?.uuid === _uuid);
      if (tool) {
        return tool.name ?? '';
      }
    }
    return '';
  }
}
