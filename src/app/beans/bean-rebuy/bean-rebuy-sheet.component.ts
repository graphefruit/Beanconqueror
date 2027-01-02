import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import {
  ChoiceSheetComponent,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { MoreRowComponent } from '../../../components/ui/more-row/more-row.component';
import { RoastSwatchesComponent } from '../../../components/ui/roast-swatches/roast-swatches.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKey,
  SheetKeysComponent,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { SwitchRowComponent } from '../../../components/ui/switch-row/switch-row.component';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { IBean } from '../../../interfaces/bean/iBean';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  focusAfterRender,
  revealAfterRender,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import {
  BEAN_ROASTING_TYPES,
  beanFieldInForm,
  BeanFieldKey,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  cellNumberText,
  costCell,
} from '../../../stores/beans/bean-form-layout-rules';
import { hasBeanName } from '../../../stores/beans/bean-form-rules';
import { storedText } from '../../../stores/beans/bean-page-rules';
import {
  carriedText,
  originsText,
  Rebuy,
  shownOrigin,
} from '../../../stores/beans/bean-rebuy-rules';
import { roastDateAhead } from '../../../stores/beans/bean-rules';
import { ingestBean } from '../../../stores/beans/bean.store';
import {
  PackGroupCommands,
  PacksDone,
} from '../../../stores/beans/pack-group-commands';
import { AppClock } from '../../../stores/core/app-clock';
import {
  positiveDecimal,
  typedNumberText,
} from '../../../stores/core/number-text';
import { DeviceState } from '../../../stores/devices/device-state';
import { scaleGrams } from '../../../stores/devices/scale-grams';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { injectEquipmentForm } from '../../equipment/equipment-form';
import { BeanDateRowComponent } from '../bean-form/bean-date-row.component';
import { BeanFormSaving } from '../bean-form/bean-form-saving';
import { BeanPhotoCopies } from '../bean-freeze/bean-photo-copies';

/** Closed with this role by "All fields", with a `RebuyDraft`. */
export const ALL_FIELDS_ROLE = 'fields';
/** Closed with this role once the bag is stored, with `PacksDone`. */
export const BOUGHT_ROLE = 'saved';

/** What the sheet holds, for the bean form to go on with. */
export interface RebuyDraft {
  readonly bean: Partial<IBean>;
  readonly join: boolean;
  /** Something was typed or chosen, which the form asks about before it is lost. */
  readonly changed: boolean;
}

/**
 * "Buy again": another bag of a coffee. Only the roast date is new, what the
 * bag before has is taken over and folded. Stores the bag with one save, with
 * the other bags on one card unless the switch is off; when that fails the
 * sheet stays open. "All fields" goes on in the bean form.
 */
@Component({
  selector: 'app-bean-rebuy-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    BeanDateRowComponent,
    CellComponent,
    CellGridComponent,
    IonContent,
    IonFooter,
    IonIcon,
    MoreRowComponent,
    RoastSwatchesComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    SwitchRowComponent,
    ThumbComponent,
  ],
  templateUrl: './bean-rebuy-sheet.component.html',
  styleUrl: './bean-rebuy-sheet.component.scss',
})
export class BeanRebuySheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly modalController = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly announcer = inject(Announcer);
  private readonly commands = inject(PackGroupCommands);
  private readonly photoCopies = inject(BeanPhotoCopies);
  private readonly clock = inject(AppClock);
  private readonly uiAlert = inject(UIAlert);
  private readonly saving = new BeanFormSaving();
  private readonly t = appText();
  private readonly language = appLanguage();
  protected readonly devices = inject(DeviceState);
  protected readonly settings = inject(SettingsStore).settings;

  public readonly rebuy = input.required<Rebuy>();

  public readonly draft = linkedSignal<Partial<IBean>>(() =>
    structuredClone(this.rebuy().start),
  );
  public readonly join = signal(true);
  /** Numbers as they are typed. */
  private readonly typed = signal<Readonly<Record<string, string>>>({});
  protected readonly unfolded = signal(false);
  private readonly nameMissing = signal(false);

  private readonly form = injectEquipmentForm({
    initial: () => ({ bean: this.rebuy().start, join: true }),
    current: () => ({ bean: this.draft(), join: this.join() }),
  });
  public readonly busy = this.form.saving;

  protected readonly large = largeTextOfApp();
  protected readonly photo = computed(() => this.rebuy().photos[0]);
  protected readonly degree = computed(() =>
    positiveDecimal(this.draft().roast_range),
  );
  protected readonly degreeText = computed(() =>
    this.degree() > 0 ? typedNumberText(this.degree(), this.language()) : '',
  );
  protected readonly type = computed(() => this.typeOf(this.draft()));
  /** Roaster and roast type of the coffee, not as they are changed below. */
  protected readonly line = computed(() => {
    const { start } = this.rebuy();
    return [storedText(start.roaster).trim(), this.typeOf(start)]
      .filter((part) => part !== '')
      .join(' · ');
  });
  protected readonly origins = computed(() => originsText(this.draft()));
  protected readonly carried = computed(() =>
    carriedText(this.draft(), this.settings().bean_manage_parameters, {
      type: this.type(),
      degree: this.degreeText()
        ? this.t('BEAN_PACK_CARRIED_DEGREE', { degree: this.degreeText() })
        : '',
    }),
  );
  protected readonly weightText = computed(
    () =>
      this.typed().weight ??
      cellNumberText(this.draft().weight, this.language()),
  );
  protected readonly cost = computed(() =>
    costCell(this.draft().cost, this.language(), this.settings().currency),
  );
  protected readonly costText = computed(
    () => this.typed().cost ?? this.cost().value,
  );
  protected readonly dateError = computed(() =>
    roastDateAhead(this.draft().roastingDate, this.clock.today())
      ? 'BEAN_ROAST_DATE_FUTURE'
      : '',
  );
  protected readonly nameError = computed(() =>
    this.nameMissing() && !hasBeanName({ name: this.text('name') })
      ? 'BEAN.VALIDATION.NAME_REQUIRED'
      : '',
  );
  protected readonly keys = computed((): SheetKey[] => [
    {
      press: 'add',
      text: this.t('BEAN_PACK_ADD'),
      isMain: true,
      isWaiting: this.busy(),
    },
  ]);

  public constructor() {
    addIcons({ chevronDownOutline });
    // With two scales one is connected for weighing beans when none is.
    inject(ScaleSwitch).forBeans();
  }

  private typeOf({ bean_roasting_type: type }: Partial<IBean>): string {
    const known = BEAN_ROASTING_TYPES.find(
      ({ value }) => value === String(type),
    );
    return known ? this.t(known.label) : '';
  }

  protected inForm(key: BeanFieldKey): boolean {
    return beanFieldInForm(this.settings().bean_manage_parameters, key);
  }

  protected text(key: 'name' | 'roaster' | 'aromatics'): string {
    return storedText(this.draft()[key]);
  }

  protected originText(key: 'country' | 'processing'): string {
    const draft = this.draft();
    return storedText(draft.bean_information?.[shownOrigin(draft)]?.[key]);
  }

  public set(key: keyof IBean, value: unknown): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  protected setOrigin(key: 'country' | 'processing', value: string): void {
    const origins = [...(this.draft().bean_information ?? [])];
    const at = shownOrigin(this.draft());
    origins[at] = { ...origins[at], [key]: value };
    this.set('bean_information', origins);
  }

  public setRoastDate(date: string): void {
    this.set('roastingDate', date);
    if (this.dateError()) {
      this.announcer.announce(this.t(this.dateError()));
    }
  }

  protected typeNumber(key: 'weight' | 'cost', text: string): void {
    this.typed.update((typed) => ({ ...typed, [key]: text }));
    this.set(key, positiveDecimal(text, this.language()));
  }

  protected weigh(): void {
    const grams = scaleGrams(this.devices.scale());
    if (grams > 0) {
      this.typeNumber('weight', typedNumberText(grams, this.language()));
    }
  }

  protected async chooseType(): Promise<void> {
    const chosen = await openChosen<BEAN_ROASTING_TYPE_ENUM>(
      this.modalController,
      this.tabletLayout.tablet(),
      ChoiceSheetComponent,
      {
        title: this.t('BEAN_DATA_ROASTING_TYPE'),
        options: [
          { value: 'UNKNOWN', label: 'BEAN_ROASTING_TYPE_UNKNOWN' },
          ...BEAN_ROASTING_TYPES,
        ],
        value: this.draft().bean_roasting_type ?? 'UNKNOWN',
      },
    );
    if (chosen !== undefined) {
      this.set('bean_roasting_type', chosen);
    }
    this.focus('#bean-rebuy-type');
  }

  public close(): Promise<void> {
    return this.form.guard.confirmDismiss();
  }

  protected async allFields(): Promise<void> {
    if (this.busy()) {
      return;
    }
    const draft: RebuyDraft = {
      bean: this.draft(),
      join: this.join(),
      changed: this.form.changed(),
    };
    await this.form.hostModal?.dismiss(draft, ALL_FIELDS_ROLE);
  }

  public add(): Promise<void> {
    return this.form.run(() => this.store());
  }

  private async store(): Promise<void> {
    if (!hasBeanName({ name: this.text('name') })) {
      this.nameMissing.set(true);
      this.unfolded.set(true);
      this.announcer.announce(this.t('BEAN.VALIDATION.NAME_REQUIRED'));
      this.focus('#bean-rebuy-name input, #bean-rebuy-name textarea');
      return;
    }
    // The day may have changed since the clock last ticked.
    this.clock.tick();
    if (this.dateError()) {
      this.announcer.announce(this.t(this.dateError()));
      this.focus('app-bean-date-row button');
      return;
    }
    const { from, photos } = this.rebuy();
    const copies = await this.saving.copyPhotos(photos);
    const bean = ingestBean(
      JSON.stringify({ ...this.draft(), attachments: copies }),
    );
    let done: PacksDone | undefined;
    const isStored = await storedOrReported(this.uiAlert, async () => {
      done = await this.commands.buyAgain(from, bean, this.join());
      return done !== undefined;
    });
    if (!isStored) {
      await this.photoCopies.remove(copies);
      return;
    }
    this.saving.report(false, false, bean, true);
    await this.form.leave(true, done);
  }

  /** The box goes into view whole, with what is wrong with it below. */
  private focus(selector: string): void {
    const find = () =>
      this.host.nativeElement.querySelector<HTMLElement>(selector);
    focusAfterRender(this.injector, find);
    revealAfterRender(this.injector, () =>
      find()?.closest('app-cell, app-bean-date-row'),
    );
  }
}
