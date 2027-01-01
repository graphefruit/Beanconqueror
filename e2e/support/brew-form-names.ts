import { NEW_BREW } from '../tools/new-brew';

/**
 * What the form of a brew that is built anew calls or marks up in another way than that of today.
 * Only here do the browser tests know which of the two they have before them.
 */
interface BrewFormNames {
  /** The form by its markup, for specs that look for it in the page on every frame. */
  readonly markup: {
    readonly whole: string;
    /** Leaves the form, there before the fields. */
    readonly back: string;
    /** Its fields, which show once the form is built. */
    readonly fields: string;
    /** "Save" in its bar. */
    readonly save: string;
  };
  /** The button that leaves it, in its head. */
  readonly leave: string;
  /** Opens the live view. */
  readonly live: string;
  /** Fields whose name in the form of today has the unit in it. */
  readonly fields: Readonly<Record<string, string>>;
  /** What the key of its method is called before the name of the method. */
  readonly method: (name: string) => string | RegExp;
  /** The bean of the brew and its chooser. */
  readonly bean: {
    /** The part of the form that holds its key, the first one with this name. */
    readonly place: string;
    readonly key: RegExp;
    /** By its markup, as is the name of a bean in it. */
    readonly chooser: string;
    readonly name: string;
    /** What is tapped after a row; none where the row itself chooses. */
    readonly then?: string;
  };
}

const TODAY: BrewFormNames = {
  markup: {
    whole: 'brew-add',
    back: 'brew-add app-header-dismiss-button ion-button',
    fields: 'brew-add brew-brewing ion-input',
    save: 'brew-add app-brew-bar [data-action="save"]',
  },
  leave: 'Back',
  live: 'Maximize flow graph',
  fields: {},
  method: (name) => `Preparation, ${name}`,
  bean: {
    place: 'brew-add',
    key: /^Bean Type, /,
    chooser: 'bean-modal-select',
    name: '.choice-label',
    then: 'Choose',
  },
};

const ANEW: BrewFormNames = {
  markup: {
    whole: 'app-brew-new',
    back: 'app-brew-new app-form-head app-header-button ion-button',
    fields: 'app-brew-new ion-content input',
    save: 'app-brew-new app-brew-bar [data-action="save"]',
  },
  leave: 'Close',
  live: 'Live view',
  fields: {
    'Dose (g)': 'Dose',
    'Bean weight (g)': 'Bean weight',
    'Grind Speed (rpm)': 'Grind speed',
    'Total dissolved solids %': 'TDS',
    'Extraction Yield %': 'Extraction yield',
  },
  method: (name) => new RegExp(`^Preparation ${name}( |$)`),
  bean: {
    place: 'app-brew-choices',
    key: /./,
    chooser: 'app-bean-chooser',
    name: '.name',
  },
};

export const FORM_NAMES: BrewFormNames = NEW_BREW ? ANEW : TODAY;
