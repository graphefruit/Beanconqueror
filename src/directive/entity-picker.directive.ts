import {
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  OnInit,
  ProviderToken,
  Signal,
  signal,
  Type,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgControl } from '@angular/forms';

import { ModalController } from '@ionic/angular';

import { startWith } from 'rxjs';

import { BeanModalSelectComponent } from '../app/beans/bean-modal-select/bean-modal-select.component';
import { MillModalSelectComponent } from '../app/mill/mill-modal-select/mill-modal-select.component';
import { PreparationModalSelectComponent } from '../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { PreparationToolModalSelectComponent } from '../app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component';
import { RoastingMachineModalSelectComponent } from '../app/roasting-section/roasting-machine/roasting-machine-modal-select/roasting-machine-modal-select.component';
import { WaterModalSelectComponent } from '../app/water-section/water/water-modal-select/water-modal-select.component';
import { appText } from '../services/i18n/app-language';
import { BeanStore } from '../stores/beans/bean.store';
import {
  burrChoices,
  burrIdOfBrew,
  burrLabel,
  BurrMill,
} from '../stores/mills/burr-rules';
import { MillStore } from '../stores/mills/mill.store';
import { PreparationStore } from '../stores/preparations/preparation.store';
import { RoastingMachineStore } from '../stores/roasting-machines/roasting-machine.store';
import { WaterStore } from '../stores/waters/water.store';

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

interface StoredNamedEntry extends NamedEntry, ToolsEntry {
  readonly config: { readonly uuid: string };
}

interface NamedEntries {
  readonly entries: Signal<readonly StoredNamedEntry[]>;
}

interface Picker {
  readonly chooser: Type<unknown> & { COMPONENT_ID: string };
  readonly store: ProviderToken<NamedEntries>;
}

/** A function, not a constant: some of these classes are still undefined while
 * an import cycle loads this module. */
function pickerOf(_kind: EntityKind): Picker {
  const pickers: Record<EntityKind, Picker> = {
    bean: { chooser: BeanModalSelectComponent, store: BeanStore },
    mill: { chooser: MillModalSelectComponent, store: MillStore },
    water: { chooser: WaterModalSelectComponent, store: WaterStore },
    preparation: {
      chooser: PreparationModalSelectComponent,
      store: PreparationStore,
    },
    'preparation-tool': {
      chooser: PreparationToolModalSelectComponent,
      store: PreparationStore,
    },
    'roasting-machine': {
      chooser: RoastingMachineModalSelectComponent,
      store: RoastingMachineStore,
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
 * `ion-select`). The names follow the stores, so a renamed entry shows its
 * new name.
 */
@Directive({
  selector: '[ngModel][appEntityPicker],[formControl][appEntityPicker]',
  host: { '(click)': 'open($event)' },
})
export class EntityPickerDirective implements OnInit {
  private readonly control = inject(NgControl);
  private readonly modalController = inject(ModalController);
  private readonly el =
    inject<ElementRef<{ selectedText?: string }>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly text = appText();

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

  private readonly value = signal<Selection>(undefined);
  private readonly burrsOffered = computed(
    () =>
      this.appEntityPicker() === 'mill' && this.withBurrs() && !this.multiple(),
  );
  /** Undefined without a value: the field then keeps the text it shows. */
  private readonly names = computed(() => {
    const value = this.value();
    if (!value) {
      return undefined;
    }
    const uuids = typeof value === 'string' ? [value] : value;
    return uuids
      .map((uuid) => this.nameOf(uuid))
      .filter((name) => !!name)
      .join(', ');
  });

  public constructor() {
    effect(() => {
      const names = this.names();
      if (names !== undefined) {
        this.el.nativeElement.selectedText = names;
      }
    });
  }

  public ngOnInit(): void {
    // ngModel hands its value to the control only after a tick, which
    // reports it here as well.
    this.control.valueChanges
      ?.pipe(
        startWith(this.control.value as unknown),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((value) => this.value.set(value as Selection));
  }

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
    if (this.burrsOffered()) {
      // Before the grinder, so whoever hears of the change finds both.
      this.millBurr.set(data.selected_burr);
    }
    this.control.control?.setValue(
      this.multiple() ? data.selected_values : data.selected_values[0],
    );
  }

  private nameOf(_uuid: string): string {
    const kind = this.appEntityPicker();
    // A store is created with its first use, outside of this computation.
    const store = untracked(() => this.injector.get(pickerOf(kind).store));
    const entries = store.entries();
    if (kind === 'preparation-tool') {
      return this.toolName(entries, _uuid);
    }
    const entry = byUuid(entries, _uuid);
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
      ? this.text('MILL_BURR_ARCHIVED_ROW', { label })
      : label;
  }

  private toolName(
    _methods: readonly StoredNamedEntry[],
    _uuid: string,
  ): string {
    const preparationId = this.preparationId();
    const methods = preparationId ? [preparationId] : this.preparationIds();
    for (const method of methods) {
      const tool = byUuid(_methods, method)?.tools?.find(
        (_tool) => _tool.config?.uuid === _uuid,
      );
      if (tool) {
        return tool.name ?? '';
      }
    }
    return '';
  }
}

function byUuid(
  _entries: readonly StoredNamedEntry[],
  _uuid: string,
): StoredNamedEntry | undefined {
  return _entries.find((_entry) => _entry.config.uuid === _uuid);
}
