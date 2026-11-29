import { inject, Provider } from '@angular/core';

import { SettingsEditor } from '../../app/settings/settings-editor';
import { DefaultBrewParameter } from '../../classes/parameter/defaultBrewParameter';
import { ListViewBrewParameter } from '../../classes/parameter/listViewBrewParameter';
import { ManageBrewParameter } from '../../classes/parameter/manageBrewParameter';
import { RepeatBrewParameter } from '../../classes/parameter/repeatBrewParameter';
import { Preparation } from '../../classes/preparation/preparation';
import { storedOrReported } from '../../classes/storedOrReported';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { IOrderBrewParameter } from '../../interfaces/parameter/iOrderBrewParameter';
import { ISettings } from '../../interfaces/settings/iSettings';
import { UIAlert } from '../../services/uiAlert';
import { DeepReadonly } from '../../stores/core/read-only';
import { PreparationCommands } from '../../stores/preparations/preparation-commands';
import { BrewPhase } from './brew-order';

/** The brew parameters, as the settings and a method hold them. */
export interface BrewParameters {
  readonly manage_parameters: ManageBrewParameter;
  readonly default_last_coffee_parameters: DefaultBrewParameter;
  readonly visible_list_view_parameters: ListViewBrewParameter;
  readonly repeat_coffee_parameters: RepeatBrewParameter;
  readonly brew_order: IOrderBrewParameter;
}

/**
 * Whose brew parameters a tab shows: the settings as their page shows them,
 * or the copy of a method that its dialog changes and stores.
 */
export type CustomParameters = DeepReadonly<BrewParameters> | Preparation;

/** The parameters that are switched on and off. */
export type BrewParameterSection = Exclude<keyof BrewParameters, 'brew_order'>;

/** The settings hold the fields of the parameter classes, which `ISettings` leaves out. */
export function brewParametersOf(
  settings: DeepReadonly<ISettings>,
): DeepReadonly<BrewParameters> {
  return settings as unknown as DeepReadonly<BrewParameters>;
}

/** An espresso has no brew quantity of its own, only the beverage's. */
export function isBrewQuantityFixed(data: CustomParameters): boolean {
  return (
    data instanceof Preparation &&
    data.style_type === PREPARATION_STYLE_TYPE.ESPRESSO
  );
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
  private readonly preparationCommands = inject(PreparationCommands);
  private readonly uiAlert = inject(UIAlert);

  /** Resolves whether `key` of `section` was stored as `value`. */
  public toggle<S extends BrewParameterSection>(
    data: CustomParameters,
    section: S,
    key: keyof BrewParameters[S] & string,
    value: boolean,
  ): Promise<boolean> {
    if (data instanceof Preparation) {
      (data[section] as unknown as Record<string, boolean>)[key] = value;
      return this.store(data);
    }
    return this.settingsEditor().change({
      [section]: { [key]: value },
    });
  }

  /** Resolves whether the fields of `phase` were stored in `order`. */
  public reorder(
    data: CustomParameters,
    phase: BrewPhase,
    order: Record<string, number>,
  ): Promise<boolean> {
    if (data instanceof Preparation) {
      Object.assign(data.brew_order[phase], order);
      return this.store(data);
    }
    return this.settingsEditor().change({
      brew_order: { [phase]: order },
    });
  }

  private store(preparation: Preparation): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.preparationCommands.saveCustomParameters(preparation),
    );
  }

  private settingsEditor(): SettingsEditor {
    if (!this.settings) {
      throw new Error('The page of the settings provides their editor.');
    }
    return this.settings;
  }
}
