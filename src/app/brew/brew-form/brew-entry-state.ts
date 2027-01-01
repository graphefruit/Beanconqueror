import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import type {
  BrewPlan,
  BrewSession,
  Measured,
  Shot,
} from '../../../brew-session/brew-session';
import { fieldsWith, storedOne } from '../../../stores/brews/brew-choice-rules';
import type {
  AskedSources,
  HeldEntry,
  HeldSources,
  InSession,
  NextHeld,
} from '../../../stores/brews/brew-entry-held';
import { changeFacts } from '../../../stores/brews/brew-entry-held-change-rules';
import { isUntold } from '../../../stores/brews/brew-entry-held-choice-rules';
import {
  afterEvent,
  keptAt,
  nothingHeld,
  opened,
  withAnswer,
} from '../../../stores/brews/brew-entry-held-rules';
import {
  stepOf,
  takenMoments,
  targetOfHeld,
  writingOf,
} from '../../../stores/brews/brew-entry-held-value-rules';
import type {
  BrewWay,
  KeptEntry,
} from '../../../stores/brews/brew-entry-open-rules';
import {
  hasStoredShot,
  isBegun,
  shownValues,
} from '../../../stores/brews/brew-entry-rules';
import {
  besideBrew,
  brewOf,
  planOf,
  withClocks,
} from '../../../stores/brews/brew-entry-save-rules';
import type { EquipmentSources } from '../../../stores/brews/brew-equipment-rules';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import type {
  EditedBrew,
  NewBrew,
} from '../../../stores/brews/brew-save-runner';
import { stopAt } from '../../../stores/brews/brew-target-rules';
import type {
  BrewMoment,
  ChangeFacts,
} from '../../../stores/brews/changed-value-rules';
import { withShotTime } from '../../../stores/brews/shot-import-rules';
import { MACHINE_FACES } from '../machines/machine-faces';
import { BrewFormSources } from './brew-form-sources';
import { FormClocks } from './form-clocks';
import { toldBy, type MachineOfBrew } from './form-machine';

/** A rule for a brew that is held; undefined where there is nothing to do, or not now. */
type Rule = (held: HeldEntry, sources: HeldSources) => NextHeld | undefined;

const NO_SHOT: Measured = { time: { seconds: 0, milliseconds: 0 } };

/**
 * The brew of a form, and the only one that writes into it: every change is one rule and one
 * `set`, and what session and machine tell comes in by follow() alone. BrewEntryEditor has all
 * that somebody can do with it. It knows neither the page nor its parts, so another screen can
 * hold a brew in the same way.
 */
@Injectable()
export class BrewEntryState {
  private readonly stored = inject(BrewFormSources);
  private readonly destroyRef = inject(DestroyRef);
  private readonly held = signal(nothingHeld());
  private readonly at = signal<{
    readonly session?: BrewSession;
    readonly machine?: MachineOfBrew;
  }>({});

  /** Of the grinder and of the water; their time is in the entry only once they stand. */
  public readonly clocks = new FormClocks(this.stored.pace);

  /** The uuid of its method. Machine and session go by it, so none of what they tell is in it. */
  public readonly method = computed(
    () => this.held().entry.draft.values.method_of_preparation,
  );
  /** The one whose machine the brew needs: none where its shot is stored, until it is recorded anew. */
  public readonly methodToBrew = computed(() =>
    hasStoredShot(this.held().entry) ? undefined : this.method(),
  );
  private readonly storedMethod = computed(() =>
    storedOne(this.stored.choice().methods, this.method()),
  );
  public readonly style = computed(() => this.storedMethod()?.style_type);
  /** What its machine has told of itself. */
  public readonly told = toldBy(
    computed(() => this.at().machine),
    computed(() => this.storedMethod()?.connectedPreparationDevice?.type),
  );
  private readonly asked = computed<AskedSources>(() => {
    const { choice, brewsOf, curveOf, writing, settings } = this.stored;
    return {
      choice: choice(),
      faces: MACHINE_FACES,
      told: this.told(),
      brewsOf,
      curveOf,
      webhook: settings().brew_by_weight_webhook,
      writing: writing(),
    };
  });
  /** With what the machine has told by now, so that it counts in the same turn. */
  private readonly now = computed(() => withAnswer(this.held(), this.asked()));

  public readonly entry = computed(() => this.now().entry);
  public readonly undos = computed(() => this.now().undos);
  /** When it was put aside as a draft, in unix seconds. */
  public readonly keptAt = computed(() => this.now().keptAt);
  /** What the brew was to begin with at its machine is not there any more. */
  public readonly isChoiceGone = computed(() => this.now().isChoiceGone);
  /** Nobody has been told yet what the last bean, method, grinder or source has changed. */
  public readonly isUntold = computed(() => isUntold(this.now()));
  /** What a brew with this method and grinder is asked for, see `shownFields()`. */
  public readonly fields = computed(() =>
    withShotTime(
      fieldsWith(this.held().entry.draft.values, this.stored.choice()),
      this.held().undos.imported !== undefined,
    ),
  );
  private readonly whole = computed(() =>
    withClocks(this.entry(), this.clocks.running()),
  );
  public readonly shown = computed(() =>
    shownValues(this.whole(), this.measured()),
  );
  /** Bloom and first drip as they are marked. */
  public readonly moments = computed(() => takenMoments(this.shown()));
  /** How what is typed is read, and what is shown is written. */
  public readonly writing = computed(() =>
    writingOf(this.held(), this.asked()),
  );
  /** Where a weight goes that is typed as the target of the brew. */
  public readonly target = computed(() =>
    targetOfHeld(this.now(), this.asked()),
  );
  /** The grams that stop it, see `stopAt()`. */
  public readonly stop = computed(() => stopAt(this.entry(), this.asked()));
  /** Somebody has set these since the last choice. */
  public readonly isStopSetSince = computed(() => {
    const { changed } = this.entry();
    return !!changed && stopAt(changed.after, this.asked()) !== this.stop();
  });
  /** The grind sizes that the keys for finer and coarser lead to, as they are stored. */
  public readonly steps = computed(() => ({
    finer: stepOf(this.now(), -1, this.asked())?.grind,
    coarser: stepOf(this.now(), 1, this.asked())?.grind,
  }));
  /** What would be stored now. */
  public readonly asBrew = computed(() =>
    toLegacyBrew(
      brewOf(this.whole(), { measured: this.measured() }, this.fields()),
    ),
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.clocks.dispose());
  }

  public open(way: BrewWay): void {
    this.clocks.reset();
    this.change((_held, sources) => opened(way, crypto.randomUUID(), sources));
  }

  /** `beforeStart` leaves a field that is still typed in, so that its number counts. */
  public follow(
    session: BrewSession,
    machine?: MachineOfBrew,
    beforeStart: () => void = () => undefined,
  ): void {
    this.at.set({ session, ...(machine && { machine }) });
    session.events$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.kind === 'waiting' || event.kind === 'started') {
          beforeStart();
        }
        this.change((held) => ({
          held: afterEvent(held, event, session.measured()),
        }));
      });
  }

  /**
   * By the brew session, but always with its clock. No signal, as the milliseconds of that are
   * none: each of the signals here takes them anew with whatever changes it.
   */
  public measured(): Measured {
    const { session } = this.at();
    return session
      ? { ...session.measured(), time: session.clock.now() }
      : NO_SHOT;
  }

  /** What the last choice is told from; `now` is what the form shows of the brew. */
  public changeFacts(
    now: BrewMoment,
    equipment: EquipmentSources,
  ): ChangeFacts | undefined {
    const sources = { ...this.asked(), equipment };
    return changeFacts(this.now(), this.measured(), now, sources);
  }

  /** Runs a rule on the brew. False where it does not hold now, or the session refuses. */
  public change(rule: Rule): boolean {
    return untracked(() => {
      const next = rule(this.now(), this.sources());
      if (!next || (next.session && !this.putIn(next.session))) {
        return false;
      }
      this.held.set(next.held);
      return true;
    });
  }

  /** For the brew session, which asks whenever it needs it. */
  public plan(): BrewPlan {
    return planOf(this.entry(), {
      style: this.style(),
      fields: this.fields(),
    });
  }

  /** For BrewSaveRunner; `shot` is what the brew session has given for that. */
  public toSave(shot: Shot | undefined): NewBrew & EditedBrew {
    const entry = this.whole();
    return {
      ...besideBrew(entry, shot, this.fields()),
      brew: toLegacyBrew(
        brewOf(entry, { measured: this.measured() }, this.fields()),
      ),
      formerGraph: this.now().opened.stored?.flow_profile,
      photos: entry.photos,
    };
  }

  /** Whether something would be lost if the form closed now. */
  public isBegun(): boolean {
    return isBegun(this.whole(), this.now().opened, {
      measured: this.measured(),
      undo: this.undos().reset,
    });
  }

  /** For the next "+"; `at` is now, in unix seconds. */
  public kept(at: number): KeptEntry {
    const { now, shot } = this.sources();
    const held = { ...this.now(), entry: this.whole() };
    return keptAt(held, at, { time: now.measured.time, shot });
  }

  private sources(): HeldSources {
    const state = this.at().session?.state();
    return {
      ...this.asked(),
      now: { phase: state?.phase ?? 'before', measured: this.measured() },
      ...(state?.phase === 'done' && { shot: state.shot }),
    };
  }

  private putIn(content: InSession): boolean {
    const { session } = this.at();
    if ('shot' in content) {
      return session.load(content.shot);
    }
    if ('typed' in content) {
      session.enterTime(content.typed);
      return true;
    }
    const isEmpty =
      session.state().phase === 'before' || session.load(undefined);
    if (isEmpty) {
      session.enterTime(content.time);
    }
    return isEmpty;
  }
}
