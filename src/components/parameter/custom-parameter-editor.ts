import {
  inject,
  InjectionToken,
  Injector,
  Provider,
  Signal,
} from '@angular/core';

import { SettingsEditor } from '../../app/settings/settings-editor';
import { DefaultBrewParameter } from '../../classes/parameter/defaultBrewParameter';
import { ListViewBrewParameter } from '../../classes/parameter/listViewBrewParameter';
import { ManageBrewParameter } from '../../classes/parameter/manageBrewParameter';
import { RepeatBrewParameter } from '../../classes/parameter/repeatBrewParameter';
import { Preparation } from '../../classes/preparation/preparation';
import { storedOrReported } from '../../classes/storedOrReported';
import PREPARATION_TRACKING from '../../data/tracking/preparationTracking';
import SETTINGS_TRACKING from '../../data/tracking/settingsTracking';
import { ICardView } from '../../interfaces/parameter/iCardView';
import { IOrderBrewParameter } from '../../interfaces/parameter/iOrderBrewParameter';
import { ISettings } from '../../interfaces/settings/iSettings';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import {
  BrewCardPatch,
  BrewCardSets,
  CardParam,
} from '../../stores/brews/brew-card-rules';
import {
  BrewOrderField,
  writtenBrewOrder,
} from '../../stores/brews/brew-field-order-rules';
import {
  StoredMethodFields,
  TakeOver,
  takeOver,
} from '../../stores/brews/brew-takeover-rules';
import { DeepReadonly, jsonCopy } from '../../stores/core/read-only';
import {
  CustomParametersPatch,
  PreparationCommands,
} from '../../stores/preparations/preparation-commands';
import {
  OwnFields,
  ownFieldsOf,
  shownOwnFields,
} from '../../stores/preparations/preparation-form-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { BackupCommands } from '../../stores/settings/backup-commands';
import { SettingsStore } from '../../stores/settings/settings.store';
import { shownStyle } from './shown-style';

/** Switches of several sets, stored together. */
export type BrewParametersChange = Partial<
  Record<BrewParameterSection, Record<string, boolean>>
>;

/** The brew parameters, as the settings and a method hold them. */
export interface BrewParameters {
  readonly manage_parameters: ManageBrewParameter;
  readonly default_last_coffee_parameters: DefaultBrewParameter;
  readonly visible_list_view_parameters: ListViewBrewParameter;
  readonly repeat_coffee_parameters: RepeatBrewParameter;
  readonly brew_order: IOrderBrewParameter;
  /** The views of the brew card; missing as delivered. */
  readonly card_view?: ICardView<CardParam>;
}

/**
 * Whose brew parameters a tab shows: the settings as their page shows them,
 * or the copy of a method that its dialog changes and stores.
 */
export type CustomParameters = DeepReadonly<BrewParameters> | Preparation;

/** The parameters that are switched on and off. */
export type BrewParameterSection = Exclude<
  keyof BrewParameters,
  'brew_order' | 'card_view'
>;

/** The settings hold the fields of the parameter classes, which `ISettings` leaves out. */
export function brewParametersOf(
  settings: DeepReadonly<ISettings>,
): DeepReadonly<BrewParameters> {
  return settings as unknown as DeepReadonly<BrewParameters>;
}

/** The sets of the brew card of a method or of the template. */
export function brewCardSetsOf(data: CustomParameters): BrewCardSets {
  return {
    manage_parameters: data.manage_parameters,
    visible_list_view_parameters: data.visible_list_view_parameters,
    card_view: data.card_view,
  };
}

/** The dialog of the fields of a method, for what it shows. */
export interface MethodFieldsDialog {
  /** A method being added: changed in place, stored by its form on "Save". */
  readonly adding: Signal<Preparation | undefined>;
  /**
   * The fields the method has stored; while it follows the template, the
   * dialog shows that one's in their place.
   */
  readonly stored: Signal<StoredMethodFields>;
  /**
   * Before a change of the method is stored: a method that follows the
   * template takes the shown fields as its own. The function returned takes
   * that back when storing failed.
   */
  adopt(): () => void;
  /**
   * Switches prefilling off in the stored fields of a method that follows the template, and
   * nothing else: it goes on following it.
   */
  switchOffStored(): Promise<void>;
  /**
   * Runs a write of the method. While one runs, the dialog shows its own copy, which is ahead
   * of what is stored, and takes nothing over from there.
   */
  during<T>(write: () => Promise<T>): Promise<T>;
}

export const METHOD_FIELDS_DIALOG = new InjectionToken<MethodFieldsDialog>(
  'METHOD_FIELDS_DIALOG',
);

/**
 * What a brew takes over with the fields that a page shows. A method changes
 * in place, so whoever asks in a `computed()` reads what tells of a change.
 */
export function injectTakeOver(): (data: CustomParameters) => TakeOver {
  const dialog = inject(METHOD_FIELDS_DIALOG, { optional: true });
  const { settings } = inject(SettingsStore);
  return (data) =>
    data instanceof Preparation
      ? takeOver(
          dialog?.stored() ?? { ...data, style_type: shownStyle(data) },
          settings(),
        )
      : takeOver(undefined, data);
}

/**
 * What takes `key` over in a new or in a repeated brew, or no longer. A method that follows
 * the template takes its fields as its own with it; its choice for repeating only counts once
 * that is switched on as well.
 */
export function takeOverChange(
  data: CustomParameters,
  entry: 'fresh' | 'repeated',
  key: BrewOrderField,
  on: boolean,
): BrewParametersChange {
  if (entry === 'fresh') {
    return { default_last_coffee_parameters: { [key]: on } };
  }
  const follows = data instanceof Preparation && !data.use_custom_parameters;
  return {
    repeat_coffee_parameters: {
      [key]: on,
      ...(follows ? { repeat_coffee_active: true } : {}),
    },
  };
}

/** For a page with the brew parameters of the settings, and its tabs. */
export function provideSettingsEditor(): Provider {
  return { provide: SettingsEditor, useFactory: () => new SettingsEditor() };
}

/**
 * Stores a change of a tab. The settings change through the editor of their
 * page, which shows the stored value again when storing failed; a method
 * changes in its dialog's copy, which is stored. A failure is reported.
 *
 * Built in the injection context of the tab.
 */
export class CustomParameterEditor {
  private readonly settings = inject(SettingsEditor, { optional: true });
  private readonly dialog = inject(METHOD_FIELDS_DIALOG, { optional: true });
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  // Only sorting needs the backup, with all it depends on.
  private readonly injector = inject(Injector);
  private writing = Promise.resolve(true);
  /** Backed up in this tab, or none was due. */
  private backedUp = false;
  /**
   * The backup the queued moves wait for: one try, and one message when it
   * fails, for all moves made meanwhile; the next move tries again.
   */
  private backingUp?: Promise<boolean>;

  /** Resolves whether `key` of `section` was stored as `value`. */
  public toggle<S extends BrewParameterSection>(
    data: CustomParameters,
    section: S,
    key: keyof BrewParameters[S] & string,
    value: boolean,
  ): Promise<boolean> {
    return this.change(data, { [section]: { [key]: value } });
  }

  /** Resolves whether all switches of `change` were stored, as one write. */
  public change(
    data: CustomParameters,
    change: BrewParametersChange,
  ): Promise<boolean> {
    if (data instanceof Preparation) {
      for (const [section, values] of Object.entries(change)) {
        Object.assign(data[section as BrewParameterSection], values);
      }
      return this.during(() => this.store(data, change));
    }
    return this.settingsEditor().change(change);
  }

  /**
   * Resolves whether a change of the views of the card was stored. A method
   * shows it in its copy at once, so a next change builds on it; with own
   * fields only the views are written, into what is stored then. When that
   * fails, the copy shows the stored views again. A method that follows the
   * template takes the shown fields as its own with it, in one write.
   */
  public changeCardView(
    data: CustomParameters,
    make: (sets: BrewCardSets) => BrewCardPatch | undefined,
  ): Promise<boolean> {
    return this.during(() => this.writeCardView(data, make));
  }

  private async writeCardView(
    data: CustomParameters,
    make: (sets: BrewCardSets) => BrewCardPatch | undefined,
  ): Promise<boolean> {
    if (!(data instanceof Preparation)) {
      // Worked out again from the stored settings when they are written; a
      // change that comes to nothing there counts as not stored.
      if (!make(brewCardSetsOf(data))) {
        return false;
      }
      let empty = false;
      const stored = await this.settingsEditor().change((settings) => {
        const patch = make(brewCardSetsOf(brewParametersOf(settings)));
        empty = !patch;
        return patch ?? {};
      });
      return stored && !empty;
    }
    const patch = make(brewCardSetsOf(data));
    if (!patch) {
      return false;
    }
    const own = data.use_custom_parameters;
    Object.assign(
      data.visible_list_view_parameters,
      patch.visible_list_view_parameters,
    );
    data.card_view = { ...data.card_view, ...jsonCopy(patch.card_view) };
    if (!own || this.dialog?.adding()) {
      return this.store(data, {}, patch);
    }
    const stored = await storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveCardView(data.config.uuid, patch),
    );
    if (!stored) {
      this.readCardViewBack(data);
    }
    return stored;
  }

  /**
   * The fields as the dialog shows the stored method: its own, or those of the
   * template while it follows the template, never its hidden own ones. Read
   * late: only a failed write needs the stores, with all they depend on.
   */
  private shownAsStored(data: Preparation): OwnFields | undefined {
    const stored = this.injector
      .get(PreparationStore)
      .entries()
      .find((entry) => entry.config.uuid === data.config.uuid);
    return (
      stored &&
      shownOwnFields(stored, this.injector.get(SettingsStore).settings())
    );
  }

  /** The views of the card of `data` as stored. */
  private readCardViewBack(data: Preparation): void {
    const stored = this.shownAsStored(data);
    if (stored) {
      data.visible_list_view_parameters = Object.assign(
        new ListViewBrewParameter(),
        stored.visible_list_view_parameters,
      );
      data.card_view = stored.card_view;
    }
  }

  /**
   * What `patch` set in `data` as stored, and nothing else: another change
   * can have been stored meanwhile.
   */
  private readBack(data: Preparation, patch: CustomParametersPatch): void {
    const stored = this.shownAsStored(data);
    if (!stored) {
      return;
    }
    for (const [name, changed] of Object.entries(patch)) {
      const set = name as BrewParameterSection | 'brew_order';
      const shown = data[set] as unknown as Record<string, unknown>;
      const before = stored[set] as unknown as Record<string, unknown>;
      for (const key of Object.keys(changed)) {
        shown[key] = before[key];
      }
    }
  }

  /**
   * Resolves whether the fields were stored in this order, as one list and
   * mirrored into the parts older versions read. Before the first list of the
   * installation is written, all data is backed up; when that fails, nothing
   * is written and the user is told. Moves are written one after the other.
   */
  public reorder(
    data: CustomParameters,
    fields: readonly BrewOrderField[],
  ): Promise<boolean> {
    if (data instanceof Preparation) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.REORDER_BREW,
      );
    } else {
      this.uiAnalytics.trackEvent(
        SETTINGS_TRACKING.TITLE,
        SETTINGS_TRACKING.ACTIONS.REORDER_BREW,
      );
    }
    const written = this.during(() =>
      this.writing.then(() => this.writeOrder(data, fields)),
    );
    const queue = written.catch(() => false);
    this.writing = queue;
    void queue.then(() => {
      if (this.writing === queue) {
        this.backingUp = undefined;
      }
    });
    return written;
  }

  private async writeOrder(
    data: CustomParameters,
    fields: readonly BrewOrderField[],
  ): Promise<boolean> {
    if (!this.backedUp) {
      this.backingUp ??= this.backup();
      if (!(await this.backingUp)) {
        return false;
      }
    }
    const order = writtenBrewOrder(fields);
    if (data instanceof Preparation) {
      Object.assign(data.brew_order, order);
      return this.store(data, { brew_order: order });
    }
    return this.settingsEditor().change({ brew_order: order });
  }

  private async backup(): Promise<boolean> {
    this.backedUp = await this.injector
      .get(BackupCommands)
      .backupBeforeFirstFlatBrewOrder((write) =>
        this.uiAlert.withLoadingSpinner(write, 'MILL_MERGE_BUSY'),
      );
    if (!this.backedUp) {
      await this.uiAlert.showMessage(
        'BREW_ORDER_BACKUP_FAILED',
        'CARE',
        undefined,
        true,
      );
    }
    return this.backedUp;
  }

  /**
   * Stores `patch`, what changed. A method that follows the template takes
   * the shown fields as its own first, so then all of them are written, `card`
   * among them, unless it got own fields elsewhere. When storing fails, the
   * copy shows what is stored again.
   */
  private async store(
    preparation: Preparation,
    patch: CustomParametersPatch,
    card?: BrewCardPatch,
  ): Promise<boolean> {
    const following = !preparation.use_custom_parameters;
    const takeBack = this.dialog?.adopt();
    if (this.dialog?.adding()) {
      return true;
    }
    const adopted = following && preparation.use_custom_parameters;
    const stored = await storedOrReported(this.uiAlert, () =>
      adopted
        ? this.preparationCommands.saveCustomParameters(
            preparation.config.uuid,
            ownFieldsOf(preparation),
            { sets: patch, card },
          )
        : this.preparationCommands.saveCustomParameters(
            preparation.config.uuid,
            patch,
          ),
    );
    if (!stored) {
      if (adopted) {
        takeBack?.();
      } else {
        this.readBack(preparation, patch);
      }
    }
    return stored;
  }

  private during<T>(write: () => Promise<T>): Promise<T> {
    return this.dialog ? this.dialog.during(write) : write();
  }

  private settingsEditor(): SettingsEditor {
    if (!this.settings) {
      throw new Error('The page of the settings provides their editor.');
    }
    return this.settings;
  }
}
