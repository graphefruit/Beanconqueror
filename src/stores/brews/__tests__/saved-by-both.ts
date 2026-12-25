import { TestBed } from '@angular/core/testing';

import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import type { Measured, Shot } from '../../../brew-session/brew-session';
import {
  WeighedAmount,
  weighedAmount,
} from '../../../brew-session/rules/measured-weight';
import { inMilliseconds } from '../../../brew-session/rules/timer-status';
import { BrewFlow, IBrewWeightFlow } from '../../../classes/brew/brewFlow';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IManageBrewParameter } from '../../../interfaces/parameter/iManageBrewParameter';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import {
  BrewFormHarness,
  StoredForBrewing,
  WayIn,
} from '../../../test-utils/brew-form-harness';
import { settle } from '../../../test-utils/fake-clock';
import { jsonCopy } from '../../core/read-only';
import { TEXT_SCALE } from '../../mills/grind-scale';
import { MillStore } from '../../mills/mill.store';
import { PreparationStore } from '../../preparations/preparation.store';
import { SettingsStore } from '../../settings/settings.store';
import type { DraftField, DraftValues, FieldContent } from '../brew-draft';
import { valuesOfBrew } from '../brew-draft-rules';
import { besideBrew, brewOf } from '../brew-entry-save-rules';
import { withChoice } from '../brew-entry-undo-rules';
import { shownFields } from '../brew-field-rules';
import type { BrewFieldKey } from '../brew-fields';
import { toLegacyBrew } from '../brew-overview.store';
import { BrewPrefillStore } from '../brew-prefill.store';
import { BrewSaveRunner } from '../brew-save-runner';
import { BrewUsageStore } from '../brew-usage.store';
import { readField, TypedField } from '../field-text-rules';
import { machineChoice, MachineSources } from '../machine-choice-rules';
import { draftWith, entryWith, PlayedBrew } from './played-brew';

/** The fields of the form of today that somebody types into, by the names that they have there. */
export const TYPED_FIELDS = {
  grind_size: 'Grind Setting',
  grind_weight: 'Dose (g)',
  bean_weight_in: 'Bean weight (g)',
  mill_speed: 'Grind Speed (rpm)',
  brew_temperature: 'Brew Temperature',
  pressure_profile: 'Brew profile',
  brew_quantity: 'Amount of water',
  brew_beverage_quantity: 'Beverage quantity',
  tds: 'Total dissolved solids %',
  coffee_type: 'Coffee Type',
  coffee_concentration: 'Coffee Concentration',
  note: 'Notes',
} as const satisfies Partial<Record<TypedField, string>>;

/** Those that it asks for in a dialog. */
export const TIME_FIELDS = {
  mill_timer: 'Grind Time',
  brew_temperature_time: 'Temperature Time',
  brew_time: 'Brew time',
  coffee_blooming_time: 'Bloom Time / Pre-infusion',
  coffee_first_drip_time: 'First drip time',
} as const satisfies Partial<Record<TypedField, string>>;

/** And those that are chosen; an entry has its name as its uuid. */
export const CHOSEN_FIELDS = {
  bean_type: ['Bean Type', 'bean'],
  method_of_preparation: ['Preparation', 'method_of_preparation'],
  mill: ['Grinder', 'mill'],
  water: ['Water', 'water'],
  vessel: ['Vessel', 'vessel'],
} as const satisfies Partial<
  Record<DraftField, readonly [string, keyof DraftValues]>
>;

/** The amounts of a brew that a tap takes from the scale. */
const WEIGHED_FIELDS = {
  brew_quantity: 'Set brew water quantity from scale',
  brew_beverage_quantity: 'Set beverage quantity from scale',
} as const satisfies Partial<Record<TypedField, string>>;

/** The field that each of them is typed into. */
const FIELD_OF_AMOUNT = {
  water: 'brew_quantity',
  beverage: 'brew_beverage_quantity',
} as const satisfies Record<WeighedAmount, Weighed>;

const PARTS_OF_SHOT = 10;

type Typed = keyof typeof TYPED_FIELDS;
type Weighed = keyof typeof WEIGHED_FIELDS;
type Timed = keyof typeof TIME_FIELDS;
type Chosen = keyof typeof CHOSEN_FIELDS;

/** A brew as both have stored it. */
export interface Saved {
  readonly today: IBrew;
  readonly now: IBrew;
}

/**
 * One brew in the form of today and by the new rules, on the same stored data: whatever is
 * done to it is done in both, and then both save it. It goes with the form of today.
 */
export class SavedByBoth {
  private readonly form = new BrewFormHarness();
  private readonly scale = new RecordedScale();
  /** As it stands in the form of today, which changes it in place. */
  private live: Readonly<IBrew>;
  private brew: PlayedBrew;
  /** A stored brew as it was opened. */
  private opened: IBrew | undefined;
  private beganAt: number | undefined;

  public async stores(data: StoredForBrewing): Promise<void> {
    await this.form.store(data);
  }

  /** Both begin with what the form of today begins with. */
  public async opens(way: WayIn, withScale = false): Promise<void> {
    if (withScale) {
      await this.form.connect(this.scale);
    }
    this.live = await this.form.open(way);
    this.beganAt = undefined;
    this.opened = way.edit && this.storedBrew(way.edit);
    this.brew = this.opened
      ? PlayedBrew.again(this.opened)
      : new PlayedBrew(
          entryWith({
            uuid: `new ${Date.now()}`,
            draft: draftWith(valuesOfBrew(jsonCopy(this.live))),
          }),
        );
  }

  /** Those of these fields that the form of today has now. */
  public async has<F extends string>(
    names: Readonly<Record<F, string>>,
  ): Promise<F[]> {
    const shown = await this.form.fields.names();
    return (Object.keys(names) as F[]).filter((field) =>
      shown.includes(names[field]),
    );
  }

  public async types(field: Typed | Timed, text: string): Promise<void> {
    const { fields } = this.form;
    if (field in TYPED_FIELDS) {
      await fields.type(TYPED_FIELDS[field as Typed], text);
    } else if (text === '') {
      await fields.deleteTime(TIME_FIELDS[field as Timed]);
    } else {
      await fields.setTime(TIME_FIELDS[field as Timed], text);
    }
    this.brew.types(field, this.read(field, text));
  }

  public async chooses(field: Chosen, name: string): Promise<void> {
    const [label, key] = CHOSEN_FIELDS[field];
    await this.form.fields.choose(label, name);
    const { entry: before } = this.brew;
    this.brew.types(field, { [key]: name });
    if (field === 'method_of_preparation') {
      // Accessories go with their method, and what was chosen at its machine is set aside.
      const { draft } = this.brew.types(
        'method_of_preparation_tool',
        'emptied',
      ).entry;
      this.brew.entry = withChoice(
        before,
        draft,
        machineChoice(before, draft, this.machine()),
      );
    }
  }

  private machine(): MachineSources {
    const usage = TestBed.inject(BrewUsageStore);
    return {
      method: this.method(),
      faces: MACHINE_FACES,
      told: { connected: undefined },
      index: TestBed.inject(BrewPrefillStore).index,
      brewsOf: (method) => usage.storedBrewsOf('method_of_preparation', method),
    };
  }

  public async rates(rating: number | 'none'): Promise<void> {
    await this.form.fields.rate(rating);
    this.brew.types('rating', { rating: rating === 'none' ? -1 : rating });
  }

  /** In the settings, while the form is open. */
  public async switchesOff(field: keyof IManageBrewParameter): Promise<void> {
    await settle(
      TestBed.inject(SettingsStore).update(({ manage_parameters }) => {
        manage_parameters[field] = false;
      }),
    );
    await this.form.wait(200);
  }

  /** Puts these grams on the scale and takes them over. */
  public async weighs(amount: Weighed, grams: number): Promise<void> {
    this.scale.put({ brew: grams });
    await this.form.wait(200);
    await this.form.tap(WEIGHED_FIELDS[amount]);
    this.brew.takes(amount, { [amount]: this.live[amount] });
  }

  public async dates(at: Date): Promise<void> {
    await this.form.fields.pickDate('Creation Date', at);
    this.brew.entry = {
      ...this.brew.entry,
      at: Math.floor(at.getTime() / 1000),
    };
  }

  /** "Record anew" of a stored brew. */
  public async recordsAnew(): Promise<void> {
    await this.form.recordAnew();
    this.brew.resets();
  }

  /** From "Start" to "Done", while this weight comes onto the scale. */
  public async runs(ms: number, grams: number): Promise<void> {
    const measuredAs = weighedAmount({ espresso: this.isEspresso() });
    const amount = FIELD_OF_AMOUNT[measuredAs];
    const before = this.live[amount];
    this.scale.put({ brew: 0 });
    await this.form.tap('Start timer');
    this.beganAt = Date.now();
    for (let part = 1; part <= PARTS_OF_SHOT; part++) {
      await this.form.wait(ms / PARTS_OF_SHOT);
      this.scale.put({ brew: (grams * part) / PARTS_OF_SHOT });
    }
    await this.form.tap('Done');
    const { live } = this;
    const time = {
      seconds: live.brew_time,
      milliseconds: live.brew_time_milliseconds,
    };
    // Else it still is what stood there before, as nothing was weighed.
    const weighed = live[amount] !== before && {
      [measuredAs]: live[amount],
    };
    this.brew
      .starts()
      .measures({ time, ...weighed, ...this.firstDrip() })
      .stops();
  }

  /** What the scale has found in a field for it; the form empties that when a shot begins. */
  private firstDrip(): Measured {
    const { live } = this;
    const firstDrip = {
      seconds: live.coffee_first_drip_time,
      milliseconds: live.coffee_first_drip_time_milliseconds,
    };
    const isFound =
      this.isEspresso() &&
      this.fields().includes('coffee_first_drip_time') &&
      inMilliseconds(firstDrip) > 0;
    return isFound ? { firstDrip } : {};
  }

  private isEspresso(): boolean {
    return this.method()?.style_type === PREPARATION_STYLE_TYPE.ESPRESSO;
  }

  /** The brew of the new rules is stored first and taken out of the way of the other one. */
  public async saves(): Promise<Saved> {
    const now = await this.savesByRules();
    return { today: jsonCopy(await this.form.save()), now };
  }

  public close(): Promise<void> {
    return this.form.close();
  }

  /** The fields that the brew has in the new form. */
  private fields(): BrewFieldKey[] {
    const { mill } = this.brew.stored;
    return shownFields(
      TestBed.inject(SettingsStore).settings(),
      this.method(),
      TestBed.inject(MillStore)
        .entries()
        .find(({ config }) => config.uuid === mill),
    );
  }

  private async savesByRules(): Promise<IBrew> {
    const { opened } = this;
    const { entry } = this.brew;
    const fields = this.fields();
    const shot = this.shot();
    const brew = toLegacyBrew(brewOf(entry, shot, fields));
    const beside = besideBrew(entry, shot, fields);
    const runner = TestBed.inject(BrewSaveRunner);
    if (!opened) {
      await settle(runner.add({ brew, ...beside }));
      return this.storedBrew(entry.uuid);
    }
    await settle(
      runner.edit({ brew, formerGraph: opened.flow_profile, ...beside }),
    );
    const now = this.storedBrew(entry.uuid);
    await settle(
      TestBed.inject(UIBrewStorage).applyChanges({ updateStored: [opened] }),
    );
    return now;
  }

  private shot(): Shot | undefined {
    const { shot } = this.brew;
    const flow = new BrewFlow();
    flow.weight.push({ actual_weight: 1 } as IBrewWeightFlow);
    return (
      shot && {
        ...shot,
        // Only a scale has drawn a curve.
        ...(this.beganAt && { beganAt: this.beganAt, flow }),
      }
    );
  }

  private method() {
    const { method_of_preparation: uuid } = this.brew.stored;
    return TestBed.inject(PreparationStore)
      .entries()
      .find(({ config }) => config.uuid === uuid);
  }

  private read(field: TypedField, text: string): FieldContent {
    const { brew_milliseconds } = TestBed.inject(SettingsStore).settings();
    return readField(field, text, {
      language: 'en',
      msDigits: brew_milliseconds ? 3 : 0,
      grindScale: TEXT_SCALE,
      grindAsNumber: false,
    });
  }

  private storedBrew(uuid: string): IBrew {
    return jsonCopy(
      TestBed.inject(UIBrewStorage).getByUUID(uuid) as object as IBrew,
    );
  }
}
