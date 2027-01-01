import { computed, inject, Injectable, linkedSignal } from '@angular/core';

import { keptView } from '../../../classes/angular/kept-view';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import type { BrewEntry } from '../../../stores/brews/brew-entry';
import type { BrewFieldKey } from '../../../stores/brews/brew-fields';
import { stopGrams } from '../../../stores/brews/brew-target-rules';
import {
  cellsNamedBy,
  readingCells,
} from '../../../stores/brews/device-line-rules';
import { deviceWarnings } from '../../../stores/brews/device-warning-rules';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import type { FieldView } from '../../../stores/brews/field-view';
import {
  beanWeightView,
  fieldView,
} from '../../../stores/brews/field-view-rules';
import { isGrindInWords } from '../../../stores/brews/grind-step-rules';
import type { MachineFacts } from '../machines/machine-face';
import { MACHINE_FACES } from '../machines/machine-faces';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormChange } from './brew-form-change';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BrewFormSave } from './brew-form-save';
import { BrewFormSources } from './brew-form-sources';
import type { BeanOfBlend } from './cards/bean-of-blend';
import { cardViews, offersUnits, workedOutIn } from './cards/card-views';
import { webhookLine } from './cards/webhook-line';
import { FieldAnswers } from './field-answers';
import { FormTyping } from './form-typing';
import { headLine } from './head-line';
import { LiveLayer } from './live-layer';
import { machineView } from './machine-view';
import { methodView, millView } from './plate/chosen-view-rules';
import {
  earlierGrinds,
  grindView,
  type EarlierGrindFacts,
} from './plate/grind-view-rules';
import {
  asksForAll,
  isStopFresh,
  recipeView,
  type RecipeFacts,
} from './plate/recipe-view-rules';
import { withAnswers } from './tool-answers';

/**
 * What each part of the form is given, by the rule of that part. A part gets something new only
 * where it has changed, and below the live view none of them gets anything.
 */
@Injectable()
export class BrewFormView {
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly lastChange = inject(BrewFormChange);
  private readonly devices = inject(BrewFormDevices);
  private readonly stored = inject(BrewFormSources);
  private readonly live = inject(LiveLayer);
  private readonly answers = inject(FieldAnswers);
  private readonly typing = inject(FormTyping);
  private readonly saving = inject(BrewFormSave);

  private readonly values = computed(() => this.brew.entry().draft.values);
  /** What it has changed is marked once somebody has been told of it. */
  private readonly change = computed(() =>
    this.brew.isUntold() ? undefined : this.brew.entry().draft.change,
  );
  private readonly phase = computed(() => this.facts.now().state.phase);

  /** Of all the fields that the brew has, in their order. */
  private readonly fields = computed(
    () => new Map(this.brew.fields().map((key) => [key, this.fieldNow(key)])),
  );

  /**
   * The phase that plate and cards stand for. They wait until nobody types any more: with a field
   * that goes to another place would go the focus and, as WebKit tells nothing of that, the text.
   */
  private readonly placedFor = keptView(
    () => this.phase(),
    () => this.typing.isTyping(),
  );
  /** Those of the values worked out that have a box. A brew that is under way changes nothing in it. */
  private readonly workedOut = keptView(
    () => workedOutIn(this.fields()),
    () => this.typing.isTyping() || isUnderWay({ phase: this.placedFor() }),
  );

  private readonly offersUnits = keptView(
    () => offersUnits(this.fields()),
    () => this.typing.isTyping(),
  );

  /** The form shows the result. */
  public readonly isOver = computed(() => this.placedFor() === 'done');
  /** Bean, method and grinder cannot be chosen from the tap on "Start" to the end of the shot. */
  public readonly isLocked = computed(() =>
    isUnderWay({ phase: this.phase() }),
  );
  /** The same for the plate itself, which is covered then where the live view opens. */
  public readonly plateLocked = this.shown(() => this.isLocked());
  /** "Save" stands in the title until the brew begins; then the bar has it. */
  public readonly saves = this.shown(() => this.phase() === 'before');

  public readonly beans = this.shown((): BeanOfBlend[] => {
    const now = this.facts.now();
    const words = this.facts.words();
    const fields = this.brew.fields();
    const isBlend = now.beans.length > 1;
    return this.facts.beans().map((line, at) => ({
      ...line,
      ...(isBlend &&
        fields.includes('grind_weight') && {
          dose: beanWeightView('grind_weight', at, now, words),
        }),
      ...(isBlend &&
        fields.includes('bean_weight_in') && {
          weight: beanWeightView('bean_weight_in', at, now, words),
        }),
    }));
  });
  public readonly method = this.shown(() =>
    methodView(this.facts.method(), this.change()),
  );
  public readonly mill = this.shown(() =>
    this.has('mill')
      ? millView(this.facts.mill(), this.values().mill_burr, this.change())
      : undefined,
  );

  private readonly recipeFacts = computed<RecipeFacts>(() => {
    const entry = this.brew.entry();
    return {
      views: this.fields(),
      phase: this.placedFor(),
      target: this.brew.target(),
      stop: this.stopOf(entry),
      isStopFresh:
        !this.brew.isUntold() && isStopFresh(entry, (one) => this.stopOf(one)),
      isWeighed: this.facts.now().sources.weight !== null,
      isFirstBrew: this.stored.choice().index().newest === undefined,
      isTyping: this.typing.isTyping(),
      words: this.facts.words(),
    };
  });
  /** The three boxes of the first brew stand there. */
  private readonly isAsked = linkedSignal<RecipeFacts, boolean>({
    source: () => this.recipeFacts(),
    computation: (facts, before) => asksForAll(facts, before?.value),
  });
  public readonly recipe = this.shown(() =>
    recipeView(this.recipeFacts(), this.isAsked()),
  );
  /** A sentence leads no plate, so it stands on a card. It goes there once nobody types any more. */
  private readonly isGrindInWords = keptView(
    () => isGrindInWords(this.values().grind_size),
    () => this.typing.isTyping(),
  );
  private readonly grindFacts = computed<EarlierGrindFacts | undefined>(() => {
    const size = this.fields().get('grind_size');
    return (
      size && {
        size,
        isOfOtherBean: this.facts.beanOfGrind() !== undefined,
        last: this.facts.lastGrinds(),
        words: this.facts.words(),
      }
    );
  });
  public readonly grind = this.shown(() => {
    const facts = this.grindFacts();
    const isElsewhere =
      this.recipe().grind !== undefined || this.isGrindInWords();
    return facts && !isElsewhere
      ? grindView({ ...facts, mill: this.mill(), steps: this.brew.steps() })
      : undefined;
  });
  /** For a grind size in words, which stands on a card of its own. */
  public readonly earlierGrinds = this.shown(() => {
    const facts = this.grindFacts();
    return facts && earlierGrinds(facts);
  });
  public readonly time = this.shown(() => this.fields().get('brew_time'));
  public readonly profile = this.shown(() =>
    this.fields().get('pressure_profile'),
  );

  public readonly line = this.shown(() =>
    headLine(
      {
        entry: this.brew.entry(),
        state: this.facts.now().state,
        fields: this.brew.fields(),
        isLiveOpen: this.live.isOpen(),
        hasEarlier: this.stored.brewsOf(this.brew.method()).length > 0,
        waitsFor: this.saving.waitsFor(),
        keptAt: this.brew.keptAt(),
      },
      this.facts.dayWords(),
    ),
  );

  public readonly cells = this.shown(() =>
    readingCells(this.devices.facts(), this.devices.words()),
  );
  public readonly names = computed(() => cellsNamedBy(this.cells()));
  /** Where the brew stands, for what measures it. */
  public readonly state = this.shown(() => this.devices.facts().state);
  /** Said of the shot to come alone. */
  public readonly importsCurve = this.shown(
    () => this.phase() === 'before' && this.devices.importsCurve(),
  );
  public readonly warnings = this.shown(() =>
    deviceWarnings(this.devices.facts(), this.devices.words()),
  );
  /** Also while the live view lies over the form: its title and "Start" have the program. */
  public readonly machineNow = keptView(() =>
    machineView(this.brew.entry(), this.machineFacts(), this.devices.words()),
  );
  public readonly machine = this.shown(() => this.machineNow());
  public readonly webhook = this.shown(webhookLine);
  public readonly changed = this.shown(() => this.lastChange.told()?.line);

  public readonly cards = this.shown(() => {
    const { stored, recordedAnew, at } = this.brew.entry();
    const recipe = this.recipe();
    return cardViews(this.fields(), {
      done: this.isOver(),
      stored: stored !== undefined && !recordedAnew,
      severalBeans: this.beans().length > 1,
      grindInWords: this.isGrindInWords(),
      firstRecipe: recipe.grind !== undefined,
      leadsToAmount: recipe.target !== undefined,
      timeSet: at !== undefined,
      workedOut: this.workedOut(),
      offersUnits: this.offersUnits(),
      filled: new Set([
        ...(this.changed() ? (['changed'] as const) : []),
        ...(this.machine().line || this.webhook()
          ? (['brewing'] as const)
          : []),
        ...(this.cells().length > 0 || this.importsCurve()
          ? (['measuring'] as const)
          : []),
        ...(this.facts.hasCurve() ? (['graph'] as const) : []),
        ...(this.isLocked() ? [] : (['adjust'] as const)),
      ]),
    });
  });

  private fieldNow(key: BrewFieldKey): FieldView {
    const view = fieldView(key, this.facts.now(), this.facts.words());
    return withAnswers(view, this.answers.now());
  }

  /** The grams that end the shot of this or of an earlier entry, each by its own method. */
  private stopOf(entry: BrewEntry): number {
    const { method_of_preparation } = entry.draft.values;
    const { methods } = this.stored.choice();
    return stopGrams(entry, {
      style: storedOne(methods, method_of_preparation)?.style_type,
      faces: MACHINE_FACES,
      webhook: this.stored.settings().brew_by_weight_webhook,
    });
  }

  private machineFacts(): MachineFacts {
    const { sources, fields } = this.facts.now();
    const { stopFrom } = this.brew.entry();
    return {
      connected: this.devices.facts().machine?.connected,
      isGone: this.brew.isChoiceGone(),
      isWeighed: sources.weight !== null,
      ...(stopFrom && { stopFrom }),
      hasFirstDrip: fields.includes('coffee_first_drip_time'),
    };
  }

  private has(field: BrewFieldKey): boolean {
    return this.brew.fields().includes(field);
  }

  private shown<T>(build: () => T) {
    return keptView(build, () => this.live.covers());
  }
}
