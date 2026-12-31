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
import { IMill } from '../../interfaces/mill/iMill';
import {
  beanDetails,
  knownPreparationType,
  matchByName,
  methodsOfType,
  millMatch,
  preparationMatch,
  usableEntries,
  type NameMatch,
} from '../../stores/brews/brew-handoff-rules';
import { FlowFiles } from '../../stores/brews/flow-files';
import { UIAlert } from '../uiAlert';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UILog } from '../uiLog';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';

const MAX_ABSOLUTE_MILLISECONDS = 24 * 60 * 60 * 1_000;
const MAX_ABSOLUTE_GRAMS = 100_000;
const MAX_CREATE_BEAN_PROMPT_NAME_LENGTH = 60;
const MAX_CREATE_PREPARATION_PROMPT_NAME_LENGTH = 60;
const MAX_CREATE_MILL_PROMPT_NAME_LENGTH = 60;

export interface IBrewImportResult {
  brew: Brew;
  brewFlow: BrewFlow;
}

/** An imported brew as it is stored. */
export interface IImportedBrew extends IBrewImportResult {
  /** The brew came with a graph, and it could not be kept. */
  flowProfileLost: boolean;
}

interface INameMatchResult {
  uuid: string;
  note?: string;
}

interface INamedEntry {
  name: string;
  config: { uuid: string };
}

@Service()
export class BrewImportService {
  private readonly beanStorage = inject(UIBeanStorage);
  private readonly millStorage = inject(UIMillStorage);
  private readonly preparationStorage = inject(UIPreparationStorage);
  private readonly brewStorage = inject(UIBrewStorage);
  private readonly flowFiles = inject(FlowFiles);
  private readonly uiLog = inject(UILog);
  private readonly settingsStorage = inject(UISettingsStorage);
  private readonly uiAlert = inject(UIAlert);

  public build(envelope: IHandoffEnvelope): IBrewImportResult {
    const brew = new Brew();
    const notes: string[] = [];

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

    const beanName = this.optionalBeanName(envelope);
    const beans = this.beanStorage.getAllEntries();
    const beanMatch = this.linkedOrFirst(
      matchByName(beans, beanName),
      beans,
      beanName,
      'Bean',
    );
    brew.bean = beanMatch.uuid;
    if (beanMatch.note) {
      notes.push(beanMatch.note);
    }

    if (envelope.brew.grinderName) {
      const found = millMatch(
        this.millStorage.getAllEntries() as IMill[],
        envelope.brew.grinderName,
      );
      const match = this.linkedOrNone(
        found,
        envelope.brew.grinderName,
        'Grinder',
      );
      brew.mill = match.uuid;
      if (found.burr) {
        brew.mill_burr = found.burr;
      }
      if (match.note) {
        notes.push(match.note);
      }
    }

    const { preparationMethod, preparationType } = envelope.brew;
    const preparations = this.preparationStorage.getAllEntries();
    const ofType = methodsOfType(preparations, preparationType);
    const method = this.linkedOrFirst(
      preparationMatch(preparations, preparationMethod, preparationType),
      ofType.length > 0 ? ofType : preparations,
      preparationMethod,
      'Preparation',
    );
    brew.method_of_preparation = method.uuid;
    if (method.note) {
      notes.push(method.note);
    }

    brew.note = [envelope.brew.note, ...notes].filter(Boolean).join('\n\n');

    return {
      brew,
      brewFlow: this.buildFlow(envelope.flow, envelope.metrics),
    };
  }

  public async ensureBeanFromHandoff(
    envelope: IHandoffEnvelope,
    nameMatch: 'single' | 'exact' = 'single',
  ): Promise<string | undefined> {
    const bean = envelope.bean;
    if (!bean || !this.canCreateBeanFromHandoff(envelope, nameMatch)) {
      return undefined;
    }

    const choice = await this.uiAlert.showConfirm(
      'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
      'BREW_IMPORT_CREATE_BEAN_TITLE',
      true,
      { name: this.promptBeanName(bean.name) },
    );
    if (choice !== 'YES') {
      return undefined;
    }

    return this.createBeanFromHandoff(envelope, nameMatch);
  }

  public canCreateBeanFromHandoff(
    envelope: IHandoffEnvelope,
    nameMatch: 'single' | 'exact' = 'single',
  ): boolean {
    const bean = envelope.bean;
    if (!bean || beanDetails(bean).length === 0) {
      return false;
    }

    // Several of the name count as having the coffee: a further one would not
    // tell them apart either.
    const match = matchByName(this.beanStorage.getAllEntries(), bean.name);
    return (
      match.kind === 'none' ||
      match.kind === 'nameless' ||
      (nameMatch === 'exact' &&
        (match.kind === 'similar' ||
          (match.kind === 'several' && match.by === 'similarName')))
    );
  }

  /**
   * Write the bean and say which one was written.
   *
   * The uuid goes back to the caller so a handoff that then fails can take
   * back the bean it created, and only that one: a name that matched an
   * existing entry returns undefined and is left alone.
   *
   * The `canCreateBeanFromHandoff` check here is not redundant with the one
   * the caller made before prompting. The URL listener does not await one
   * handoff before starting the next, so a second import of the same coffee
   * can create the bean while the first is still asking. Asking again once
   * the dialog has closed is what stops both from creating one.
   */
  public async createBeanFromHandoff(
    envelope: IHandoffEnvelope,
    nameMatch: 'single' | 'exact' = 'single',
  ): Promise<string | undefined> {
    const bean = envelope.bean;
    if (!bean || !this.canCreateBeanFromHandoff(envelope, nameMatch)) {
      return undefined;
    }

    const { entry: created, saved }: { entry: Bean; saved: boolean } =
      await this.beanStorage.addAndConfirm(this.buildBean(bean));
    if (!saved) {
      throw new Error(`Handoff bean creation failed: ${created.config.uuid}`);
    }
    return created.config.uuid;
  }

  public async ensurePreparationFromHandoff(
    envelope: IHandoffEnvelope,
  ): Promise<string | undefined> {
    if (!this.canCreatePreparationFromHandoff(envelope)) {
      return undefined;
    }

    const choice = await this.uiAlert.showConfirm(
      'BREW_IMPORT_CREATE_PREPARATION_DESCRIPTION',
      'BREW_IMPORT_CREATE_PREPARATION_TITLE',
      true,
      { name: this.promptPreparationName(envelope.brew.preparationMethod) },
    );
    if (choice !== 'YES') {
      return undefined;
    }

    return this.createPreparationFromHandoff(envelope);
  }

  public canCreatePreparationFromHandoff(envelope: IHandoffEnvelope): boolean {
    if (envelope.brew.preparationMethod.trim() === '') {
      return false;
    }

    const { preparationType } = envelope.brew;
    return (
      knownPreparationType(preparationType) !== undefined &&
      methodsOfType(this.preparationStorage.getAllEntries(), preparationType)
        .length === 0
    );
  }

  public async createPreparationFromHandoff(
    envelope: IHandoffEnvelope,
  ): Promise<string | undefined> {
    if (!this.canCreatePreparationFromHandoff(envelope)) {
      return undefined;
    }

    const { entry: created, saved }: { entry: Preparation; saved: boolean } =
      await this.preparationStorage.addAndConfirm(
        this.buildPreparation(envelope),
      );
    if (!saved) {
      throw new Error(
        `Handoff preparation creation failed: ${created.config.uuid}`,
      );
    }
    return created.config.uuid;
  }

  public async ensureMillFromHandoff(
    envelope: IHandoffEnvelope,
  ): Promise<string | undefined> {
    if (!this.canCreateMillFromHandoff(envelope)) {
      return undefined;
    }

    const choice = await this.uiAlert.showConfirm(
      'BREW_IMPORT_CREATE_MILL_DESCRIPTION',
      'BREW_IMPORT_CREATE_MILL_TITLE',
      true,
      { name: this.promptMillName(envelope.brew.grinderName) },
    );
    if (choice !== 'YES') {
      return undefined;
    }

    return this.createMillFromHandoff(envelope);
  }

  public canCreateMillFromHandoff(envelope: IHandoffEnvelope): boolean {
    return (
      millMatch(
        this.millStorage.getAllEntries() as IMill[],
        envelope.brew.grinderName,
      ).kind === 'none'
    );
  }

  public async createMillFromHandoff(
    envelope: IHandoffEnvelope,
  ): Promise<string | undefined> {
    if (!this.canCreateMillFromHandoff(envelope)) {
      return undefined;
    }

    const { entry: created, saved }: { entry: Mill; saved: boolean } =
      await this.millStorage.addAndConfirm(this.buildMill(envelope));
    if (!saved) {
      throw new Error(`Handoff mill creation failed: ${created.config.uuid}`);
    }
    return created.config.uuid;
  }

  /**
   * Stores the brew of another app, once: every save writes all brews. Its
   * graph is written before, named after the uuid the brew gets. A graph that
   * cannot be written keeps no brew from being stored. Rejects when the brew
   * was not stored; nothing of it is left then.
   */
  public async import(envelope: IHandoffEnvelope): Promise<IImportedBrew> {
    const { brew, brewFlow } = this.build(envelope);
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

  private optionalBeanName(envelope: IHandoffEnvelope): string {
    return typeof envelope.bean?.name === 'string' ? envelope.bean.name : '';
  }

  private promptBeanName(name: string): string {
    if (name.length <= MAX_CREATE_BEAN_PROMPT_NAME_LENGTH) {
      return name;
    }
    return `${name.slice(0, MAX_CREATE_BEAN_PROMPT_NAME_LENGTH - 3)}...`;
  }

  private promptPreparationName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length <= MAX_CREATE_PREPARATION_PROMPT_NAME_LENGTH) {
      return trimmed;
    }
    return `${trimmed.slice(0, MAX_CREATE_PREPARATION_PROMPT_NAME_LENGTH - 3)}...`;
  }

  private promptMillName(name: string | undefined): string {
    const trimmed = name?.trim() ?? '';
    if (trimmed.length <= MAX_CREATE_MILL_PROMPT_NAME_LENGTH) {
      return trimmed;
    }
    return `${trimmed.slice(0, MAX_CREATE_MILL_PROMPT_NAME_LENGTH - 3)}...`;
  }

  private buildBean(handoffBean: IHandoffBean): Bean {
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

  /** The match, else the first entry by name with a note that says so. */
  private linkedOrFirst(
    match: NameMatch<INamedEntry>,
    entries: readonly INamedEntry[],
    hintedName: string,
    label: string,
  ): INameMatchResult {
    if (match.kind === 'exact' || match.kind === 'similar') {
      return this.linkedOrNone(match, hintedName, label);
    }
    const [fallback] = usableEntries(entries).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    if (!fallback) {
      throw new Error(`${label} not linked: no available ${label}.`);
    }
    const shownHint = hintedName.trim();
    const hintText = shownHint ? `"${shownHint}"` : 'no name supplied';
    return {
      uuid: fallback.config.uuid,
      note: `${label} not linked: ${hintText} (${this.reasonOf(match, shownHint)}). Using "${fallback.name}".`,
    };
  }

  /** The match, with a note when the name differs or nothing was linked. */
  private linkedOrNone(
    match: NameMatch<INamedEntry>,
    hintedName: string,
    label: string,
  ): INameMatchResult {
    const shownHint = hintedName.trim();
    switch (match.kind) {
      case 'exact':
        return { uuid: match.entry.config.uuid };
      case 'similar':
        return {
          uuid: match.entry.config.uuid,
          note: `${label} linked to "${match.entry.name}" from "${shownHint}".`,
        };
      case 'nameless':
        return { uuid: '' };
      default:
        return {
          uuid: '',
          note: `${label} not linked: "${shownHint}" (${this.reasonOf(match, shownHint)}).`,
        };
    }
  }

  private reasonOf(match: NameMatch<INamedEntry>, shownHint: string): string {
    if (!shownHint) {
      return 'missing name';
    }
    return match.kind === 'several' && match.by !== 'type'
      ? 'multiple matches'
      : 'no match';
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
