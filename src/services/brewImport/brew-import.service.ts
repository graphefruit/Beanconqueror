import { inject, Service } from '@angular/core';

import moment from 'moment';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Mill } from '../../classes/mill/mill';
import { Preparation } from '../../classes/preparation/preparation';
import { BEAN_MIX_ENUM } from '../../enums/beans/mix';
import { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import type {
  IHandoffBean,
  IHandoffEnvelope,
  IHandoffFlow,
  IHandoffMetric,
} from '../../interfaces/brew/IHandoff';
import {
  knownPreparationType,
  nameKey,
  usableEntries,
  waitsForChoice,
  type HandoffChoice,
  type HandoffTarget,
} from '../../stores/brews/brew-handoff-rules';
import { FlowFiles } from '../../stores/brews/flow-files';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UILog } from '../uiLog';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';

const MAX_ABSOLUTE_MILLISECONDS = 24 * 60 * 60 * 1_000;
const MAX_ABSOLUTE_GRAMS = 100_000;

export interface IBrewImportResult {
  brew: Brew;
  brewFlow: BrewFlow;
}

/** An imported brew as it is stored. */
export interface IImportedBrew extends IBrewImportResult {
  /** The brew came with a graph, and it could not be kept. */
  flowProfileLost: boolean;
}

const LOGGED = {
  bean: 'coffees',
  preparation: 'preparations',
  mill: 'mills',
} as const;

/** Uuids of what a brew belongs to; a grinder can be missing. */
export interface HandoffLinks {
  bean?: string;
  preparation?: string;
  mill?: string;
  burr?: string;
}

export type HandoffOutcome = 'stored' | 'storedWithoutGraph' | 'failed';

/** What became of the brews that were taken. */
export type HandoffTaken =
  /** The keys of the lines to choose again, as their entry is gone. Nothing was stored. */
  | { readonly choose: readonly string[] }
  | {
      /** For each brew, by its place in the link. */
      readonly brews: readonly HandoffOutcome[];
      /**
       * Created for a brew that was not stored, and it could not be taken
       * back. The same choice takes it the next time.
       */
      readonly left: readonly CreatedEntry[];
    };

interface CreatedEntry {
  readonly of: HandoffChoice['of'];
  readonly uuid: string;
  readonly name: string;
}

interface NamedEntry {
  readonly name: string;
  readonly finished?: boolean;
  /** Of a method. */
  readonly type?: unknown;
  readonly config: { readonly uuid: string };
}

@Service()
export class BrewImportService {
  private readonly storages = {
    bean: inject(UIBeanStorage),
    preparation: inject(UIPreparationStorage),
    mill: inject(UIMillStorage),
  };
  private readonly brewStorage = inject(UIBrewStorage);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiLog = inject(UILog);
  private readonly settingsStorage = inject(UISettingsStorage);
  private lastTake: Promise<unknown> = Promise.resolve();

  public build(
    envelope: IHandoffEnvelope,
    links: HandoffLinks,
  ): IBrewImportResult {
    const brew = new Brew();

    brew.grind_weight = envelope.brew.doseIn?.value ?? 0;
    brew.brew_quantity = envelope.brew.waterIn.value;
    brew.brew_quantity_type = 'ML' as BREW_QUANTITY_TYPES_ENUM;
    brew.brew_beverage_quantity = envelope.brew.beverageOut.value;
    brew.brew_beverage_quantity_type = 'GR' as BREW_QUANTITY_TYPES_ENUM;
    this.assignSecondsAndMilliseconds(
      envelope.brew.brewTime,
      (seconds, milliseconds) => {
        brew.brew_time = seconds;
        brew.brew_time_milliseconds = milliseconds;
      },
    );
    brew.brew_temperature = envelope.brew.temperature ?? 0;
    brew.grind_size = envelope.brew.grindSize ?? '';
    brew.mill_speed = envelope.brew.grinderRpm ?? 0;
    this.assignSecondsAndMilliseconds(
      envelope.brew.firstDripTime ?? 0,
      (seconds, milliseconds) => {
        brew.coffee_first_drip_time = seconds;
        brew.coffee_first_drip_time_milliseconds = milliseconds;
      },
    );
    this.assignSecondsAndMilliseconds(
      envelope.brew.bloomTime ?? 0,
      (seconds, milliseconds) => {
        brew.coffee_blooming_time = seconds;
        brew.coffee_blooming_time_milliseconds = milliseconds;
      },
    );
    brew.rating = this.ratingOnThisScale(envelope.brew.rating);
    brew.config.unix_timestamp = Math.floor(
      Date.parse(envelope.brew.date) / 1000,
    );
    brew.customInformation.imported = envelope.imported;

    for (const [link, label] of [
      ['bean', 'Bean'],
      ['preparation', 'Preparation'],
    ] as const) {
      if (!links[link]) {
        throw new Error(`${label} not linked: no available ${label}.`);
      }
    }
    brew.bean = links.bean;
    brew.method_of_preparation = links.preparation;
    if (links.mill) {
      brew.mill = links.mill;
    }
    if (links.burr) {
      brew.mill_burr = links.burr;
    }
    brew.note = envelope.brew.note;

    return {
      brew,
      brewFlow: this.buildFlow(envelope.flow, envelope.metrics),
    };
  }

  /**
   * Stores brews of another app and creates what was chosen to be created for
   * them, as one step: afterwards every new bean, method or grinder is used by
   * a stored brew, or it is taken back. `choices` has a line for the bean and
   * the method of each brew; what is there already is never changed or removed.
   *
   * One link after the other: a brew must not go to an entry that another link
   * created and then takes back.
   */
  public take(
    envelopes: readonly IHandoffEnvelope[],
    choices: readonly HandoffChoice[],
    beforeBrew: (at: number) => void = () => undefined,
  ): Promise<HandoffTaken> {
    const taken = this.lastTake.then(() =>
      this.takeNow(envelopes, choices, beforeBrew),
    );
    this.lastTake = taken.catch(() => undefined);
    return taken;
  }

  private async takeNow(
    envelopes: readonly IHandoffEnvelope[],
    choices: readonly HandoffChoice[],
    beforeBrew: (at: number) => void,
  ): Promise<HandoffTaken> {
    const open = choices.filter(
      (choice) => waitsForChoice(choice) || this.isGone(choice),
    );
    if (open.length > 0) {
      return { choose: open.map(({ key }) => key) };
    }

    const brews = envelopes.map((): HandoffOutcome => 'failed');
    const created: CreatedEntry[] = [];
    const used = new Set<string>();
    try {
      const links = envelopes.map((): HandoffLinks => ({}));
      for (const { of, to, brews: takers } of choices) {
        if (!to) {
          continue;
        }
        const link =
          'uuid' in to
            ? { [of]: to.uuid, ...(to.burr && { burr: to.burr }) }
            : { [of]: await this.create(of, envelopes, to, created) };
        for (const at of takers) {
          Object.assign(links[at], link);
        }
      }
      for (const [at, envelope] of envelopes.entries()) {
        beforeBrew(at);
        try {
          const { brew, flowProfileLost } = await this.import(
            envelope,
            links[at],
          );
          for (const uuid of [
            brew.bean,
            brew.method_of_preparation,
            brew.mill,
          ]) {
            used.add(uuid);
          }
          brews[at] = flowProfileLost ? 'storedWithoutGraph' : 'stored';
        } catch (ex) {
          this.uiLog.error(
            `Import brew from handoff link failed: ${ex.message}`,
          );
        }
      }
    } catch (ex) {
      this.uiLog.error(`Import brews from handoff link failed: ${ex.message}`);
    }
    return {
      brews,
      left: await this.takeBack(created.filter(({ uuid }) => !used.has(uuid))),
    };
  }

  /** The entry chosen was deleted or archived since. */
  private isGone({ of, to }: HandoffChoice): boolean {
    return (
      to !== undefined &&
      'uuid' in to &&
      !usableEntries(this.entriesOf(of)).some(
        ({ config }) => config.uuid === to.uuid,
      )
    );
  }

  /**
   * The uuid of the new entry; it is added to `created`. Rejects when the
   * entry was not stored; nothing of it is left then.
   */
  private async create(
    of: HandoffChoice['of'],
    envelopes: readonly IHandoffEnvelope[],
    { createFrom, known }: Extract<HandoffTarget, { createFrom: number }>,
    created: CreatedEntry[],
  ): Promise<string> {
    const wanted: NamedEntry = this.newEntry(of, envelopes[createFrom]);
    const cameSince = usableEntries(this.entriesOf(of)).find(
      (entry) =>
        !known.has(entry.config.uuid) &&
        nameKey(entry.name) === nameKey(wanted.name) &&
        entry.type === wanted.type,
    );
    if (cameSince) {
      return cameSince.config.uuid;
    }
    const { entry, saved }: { entry: NamedEntry; saved: boolean } =
      await this.storages[of].addAndConfirm(wanted);
    const { uuid } = entry.config;
    if (!saved) {
      throw new Error(`Handoff ${of} creation failed: ${uuid}`);
    }
    created.push({ of, uuid, name: entry.name });
    return uuid;
  }

  /** Resolves those that could not be removed. */
  private async takeBack(
    entries: readonly CreatedEntry[],
  ): Promise<CreatedEntry[]> {
    const left: CreatedEntry[] = [];
    for (const entry of entries) {
      const { of, uuid } = entry;
      const failed = `Import brew from handoff link failed to roll back ${of}: ${uuid}`;
      try {
        if (await this.storages[of].removeByUUID(uuid)) {
          continue;
        }
        this.uiLog.error(failed);
      } catch (ex) {
        this.uiLog.error(`${failed} (${ex.message})`);
      }
      left.push(entry);
    }
    for (const of of new Set(left.map((entry) => entry.of))) {
      this.uiLog.error(
        `Import brews from handoff link cleanup incomplete; some handoff-created ${LOGGED[of]} may remain on disk.`,
      );
    }
    return left;
  }

  private entriesOf(of: HandoffChoice['of']): readonly NamedEntry[] {
    return this.storages[of].getAllEntries();
  }

  /** The bean, method or grinder that is created for a brew, not stored yet. */
  public newEntry(
    of: HandoffChoice['of'],
    envelope: IHandoffEnvelope,
  ): Bean | Preparation | Mill {
    switch (of) {
      case 'bean':
        return this.buildBean(envelope.bean);
      case 'preparation':
        return this.buildPreparation(envelope);
      case 'mill':
        return this.buildMill(envelope);
    }
  }

  /**
   * Stores the brew of another app, once: every save writes all brews. Its
   * graph is written before, named after the uuid the brew gets. A graph that
   * cannot be written keeps no brew from being stored. Rejects when the brew
   * was not stored; nothing of it is left then.
   */
  public async import(
    envelope: IHandoffEnvelope,
    links: HandoffLinks,
  ): Promise<IImportedBrew> {
    const { brew, brewFlow } = this.build(envelope, links);
    const uuid = crypto.randomUUID();
    brew.config.uuid = uuid;
    const flowProfileLost = !(await this.keepFlowProfile(brew, brewFlow));

    const { entry, saved }: { entry: Brew; saved: boolean } =
      await this.brewStorage.addAndConfirm(brew, {
        uuid,
        unix_timestamp: brew.config.unix_timestamp,
      });
    if (!saved) {
      await this.flowFiles.delete(brew.flow_profile);
      throw new Error(`Imported brew not stored: ${uuid}`);
    }
    return { brew: entry, brewFlow, flowProfileLost };
  }

  /** Writes the graph and names it in the brew; false when that failed. */
  private async keepFlowProfile(brew: Brew, flow: BrewFlow): Promise<boolean> {
    if (!this.hasFlowContent(flow)) {
      return true;
    }
    try {
      brew.flow_profile = await this.flowFiles.write(brew.getGraphPath(), flow);
    } catch (ex) {
      this.uiLog.error(
        `Import brew - graph of ${brew.config.uuid} not written`,
        ex,
      );
      return false;
    }
    return true;
  }

  private buildFlow(
    flow: IHandoffFlow | undefined,
    metrics: IHandoffMetric[] | undefined,
  ): BrewFlow {
    const brewFlow = new BrewFlow();

    if (flow) {
      this.assignFlowSamples(brewFlow, flow);
    }
    if (metrics) {
      this.assignMetrics(brewFlow, metrics);
    }

    return brewFlow;
  }

  private assertWithinGramLimit(total: number, field: string): void {
    if (Math.abs(total) > MAX_ABSOLUTE_GRAMS) {
      throw new Error(
        `Envelope ${field} cumulative total must be at most ${MAX_ABSOLUTE_GRAMS}`,
      );
    }
  }

  private assignFlowSamples(brewFlow: BrewFlow, flow: IHandoffFlow): void {
    let timestampMs = 0;
    let waterDispensed = 0;
    let weight = 0;
    let oldWaterDispensed = 0;
    let oldWeight = 0;
    let oldTemperature = 0;

    flow.t.forEach((timestampDelta, index) => {
      timestampMs += timestampDelta;
      if (timestampMs > MAX_ABSOLUTE_MILLISECONDS) {
        throw new Error(
          `Envelope flow.t cumulative timestamp must be at most ${MAX_ABSOLUTE_MILLISECONDS}`,
        );
      }
      waterDispensed += flow.waterDispensed[index] / 10;
      weight += flow.weight[index] / 10;
      this.assertWithinGramLimit(waterDispensed, 'flow.waterDispensed');
      this.assertWithinGramLimit(weight, 'flow.weight');

      const timestamp = this.formatTimestamp(timestampMs);
      const brewTime = this.formatBrewTime(timestampMs);
      brewFlow.weight.push({
        timestamp,
        brew_time: brewTime,
        actual_weight: weight,
        old_weight: oldWeight,
        actual_smoothed_weight: weight,
        old_smoothed_weight: oldWeight,
        calculated_real_flow: 0,
        not_mutated_weight: weight,
      });
      brewFlow.waterDispensed.push({
        actual: waterDispensed,
        old: oldWaterDispensed,
        timestamp,
        brew_time: brewTime,
      });

      if (flow.temperature) {
        const temperature = flow.temperature[index];
        brewFlow.temperatureFlow.push({
          actual_temperature: temperature,
          old_temperature: oldTemperature,
          timestamp,
          brew_time: brewTime,
        });
        oldTemperature = temperature;
      }

      oldWaterDispensed = waterDispensed;
      oldWeight = weight;
    });
  }

  private assignMetrics(brewFlow: BrewFlow, metrics: IHandoffMetric[]): void {
    const colors = this.settingsStorage.getSettings().graph_colors.customTrace;
    metrics.forEach((metric) => {
      brewFlow.customMetrics[metric.key] = metric.t.map(
        (timestampMs, index) => ({
          value: metric.v[index],
          timestamp: this.formatTimestamp(timestampMs),
          brew_time: this.formatBrewTime(timestampMs),
        }),
      );
      brewFlow.customAxes.push({
        key: metric.key,
        // The prefix is Beanconqueror chrome and stays as an i18n key; the
        // sender's metric name is opaque user data and is rendered verbatim.
        namePrefix: this.metricKindKey(metric.kind),
        name: metric.name,
        unit: metric.unit,
        colorLight: colors.active.light,
        colorDark: colors.active.dark,
      });
    });
  }

  private metricKindKey(kind: IHandoffMetric['kind']): string {
    return kind === 'target'
      ? 'BREW_IMPORT_METRIC_TARGET'
      : 'BREW_IMPORT_METRIC_MEASURED';
  }

  private hasFlowContent(brewFlow: BrewFlow): boolean {
    return (
      brewFlow.weight.length > 0 ||
      brewFlow.waterDispensed.length > 0 ||
      brewFlow.temperatureFlow.length > 0 ||
      Object.keys(brewFlow.customMetrics).length > 0
    );
  }

  private buildBean(handoffBean: IHandoffBean | undefined): Bean {
    if (!handoffBean) {
      throw new Error('Handoff bean creation failed: no bean');
    }
    const bean = new Bean();
    bean.name = handoffBean.name;
    bean.roaster = handoffBean.roaster ?? '';
    bean.roastingDate = handoffBean.roastingDate ?? '';
    bean.note = handoffBean.note ?? '';
    bean.aromatics = handoffBean.aromatics ?? '';
    bean.beanMix = this.beanMixFromHandoff(handoffBean.beanMix);
    bean.decaffeinated = handoffBean.decaffeinated ?? false;

    // Beanconqueror attachments are local file paths; remote pod images would
    // need a downloader, permissions and lifecycle policy outside this import.
    const information = this.beanInformationFromHandoff(handoffBean);
    if (information !== undefined) {
      bean.bean_information.push(information);
    }

    return bean;
  }

  private buildPreparation(envelope: IHandoffEnvelope): Preparation {
    const preparationType = knownPreparationType(envelope.brew.preparationType);
    if (preparationType === undefined) {
      throw new Error('Handoff preparation creation failed: unknown type');
    }
    const name = envelope.brew.preparationMethod.trim();
    if (name === '') {
      throw new Error('Handoff preparation creation failed: missing name');
    }

    const preparation = new Preparation();
    preparation.name = name;
    preparation.type = preparationType;
    preparation.style_type = preparation.getPresetStyleType();
    return preparation;
  }

  private buildMill(envelope: IHandoffEnvelope): Mill {
    const name = envelope.brew.grinderName?.trim() ?? '';
    if (name === '') {
      throw new Error('Handoff mill creation failed: missing name');
    }

    const mill = new Mill();
    mill.name = name;
    return mill;
  }

  private beanInformationFromHandoff(
    bean: IHandoffBean,
  ): IBeanInformation | undefined {
    if (
      !bean.origin &&
      !bean.region &&
      !bean.farm &&
      !bean.farmer &&
      !bean.elevation &&
      !bean.process &&
      !bean.variety
    ) {
      return undefined;
    }

    return {
      country: bean.origin ?? '',
      region: bean.region ?? '',
      farm: bean.farm ?? '',
      farmer: bean.farmer ?? '',
      elevation: bean.elevation ?? '',
      harvest_time: '',
      variety: bean.variety ?? '',
      processing: bean.process ?? '',
      certification: '',
      percentage: 0,
      purchasing_price: 0,
      fob_price: 0,
    };
  }

  private beanMixFromHandoff(beanMix: string | undefined): BEAN_MIX_ENUM {
    const normalized = this.normalizeBeanMix(beanMix ?? '');
    if (normalized === 'singleorigin' || normalized === 'single') {
      return 'SINGLE_ORIGIN' as BEAN_MIX_ENUM;
    }
    if (normalized === 'blend') {
      return 'BLEND' as BEAN_MIX_ENUM;
    }
    if (normalized === 'unknown') {
      return 'UNKNOWN' as BEAN_MIX_ENUM;
    }
    return 'UNKNOWN' as BEAN_MIX_ENUM;
  }

  private normalizeBeanMix(value: string): string {
    return (
      value
        .normalize('NFC')
        .trim()
        // Handoff enum keys are wire tokens, so they must not follow a user's
        // locale. Turkish casing would turn SINGLE_ORIGIN into sıngle_origin.
        .toLocaleLowerCase('en-US')
        .replace(/[\W_]/g, '')
    );
  }

  /**
   * A rating from another app, held to this user's own scale.
   *
   * Clamped rather than rescaled: the number somebody typed is the number they
   * meant, and stretching a 4 into an 8 because this install counts to ten
   * would put a verdict in the diary that nobody gave. A brew that arrives
   * unrated stays unrated, which on this scale is 0.
   */
  private ratingOnThisScale(rating: number | undefined): number {
    if (rating === undefined || rating <= 0) {
      return 0;
    }
    const ceiling = this.settingsStorage.getSettings().brew_rating;
    return Math.min(rating, ceiling);
  }

  private assignSecondsAndMilliseconds(
    value: number,
    assign: (seconds: number, milliseconds: number) => void,
  ): void {
    const totalMilliseconds = Math.round(value * 1000);
    assign(Math.trunc(totalMilliseconds / 1000), totalMilliseconds % 1000);
  }

  private formatTimestamp(milliseconds: number): string {
    return moment.utc(milliseconds).format('HH:mm:ss.SSS');
  }

  private formatBrewTime(milliseconds: number): string {
    return (milliseconds / 1000).toFixed(3);
  }
}
