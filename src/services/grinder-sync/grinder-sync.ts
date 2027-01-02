import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  Signal,
  untracked,
} from '@angular/core';

import { keptView } from '../../classes/angular/kept-view';
import type { GrinderDevice } from '../../classes/devices/grinderBluetoothDevice';
import { isArchived } from '../../stores/core/archive-rules';
import { numberText } from '../../stores/core/number-text';
import { DeviceState } from '../../stores/devices/device-state';
import { formatGrind, grindScaleOf } from '../../stores/mills/grind-scale';
import {
  isGrinderOf,
  storedGrinder,
} from '../../stores/mills/grinder-link-rules';
import {
  answered,
  awayView,
  begun,
  entered,
  formValue,
  goOn,
  isSentField,
  overdue,
  ready,
  SENT_AS,
  SentField,
  SYNC_FIELDS,
  SyncField,
  SyncInput,
  SyncState,
  SyncStep,
  SyncView,
  syncView,
  taken,
  takesPart,
  toldValues,
  turned,
} from '../../stores/mills/grinder-sync-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { Announcer } from '../a11y/announcer.service';
import { GrinderConnection } from '../coffeeBluetoothDevices/grinder-connection';
import { GrinderStandings } from '../grinder-standings';
import { appLanguage, appText } from '../i18n/app-language';
import { SearchAccess } from '../search-access.service';

/** Several steps of a stepper are sent as one. */
const STEPS_MS = 500;
/** A value that was told this long is no longer one on the way. */
const REST_MS = 1_000;
/** A device told what it took within 0.55 s. */
const ANSWER_MS = 5_000;

/** The form that a grinder is kept in step with. */
export interface GrinderSyncHost {
  /** A new or repeated brew before its start. */
  readonly active: Signal<boolean>;
  /** The uuid of the mill of the brew. */
  readonly mill: Signal<string>;
  readonly shown: Signal<ReadonlySet<SyncField>>;
  readonly values: Signal<Readonly<Record<SyncField, string | number>>>;
  /** Those that the user has emptied himself. */
  readonly cleared: Signal<ReadonlySet<SyncField>>;
  /** The field that has the focus. */
  readonly typing: Signal<SyncField | undefined>;
  /** Several values at once are one change. */
  put(values: Readonly<Partial<Record<SyncField, string | number>>>): void;
}

/** Form and grinder as they are now. */
interface Seen {
  readonly device: GrinderDevice;
  readonly mill: string;
  readonly typing: SyncField | undefined;
  readonly input: SyncInput;
}

type TimerKind = 'steps' | 'rest' | 'answer';

/**
 * Keeps the grind size, speed and bean feed of a brew and its Bluetooth grinder in step,
 * from the opening of the brew until its start. Provided by the form and over with it; it
 * knows neither the form nor the session, only the host. What follows from what is in
 * `grinder-sync-rules`; here are the times, the connection and what is announced. The
 * grind size is never sent, as the grinder ignores it.
 */
@Injectable()
export class GrinderSync {
  private readonly mills = inject(MillStore).entries;
  private readonly devices = inject(DeviceState);
  private readonly connection = inject(GrinderConnection);
  private readonly standings = inject(GrinderStandings);
  private readonly access = inject(SearchAccess);
  private readonly announcer = inject(Announcer);
  private readonly language = appLanguage();
  private readonly text = appText();

  private readonly host = signal<GrinderSyncHost | undefined>(undefined);
  private readonly isActive = computed(() => this.host()?.active() ?? false);
  /** The mill of the brew, where the brew needs its grinder. */
  private readonly mill = computed(() => {
    const host = this.host();
    const mill = this.isActive()
      ? this.mills().find((one) => one.config.uuid === host.mill())
      : undefined;
    return mill && !isArchived(mill) && takesPart(mill, host.shown()).length > 0
      ? mill
      : undefined;
  });
  private readonly told = computed(() => {
    const mill = this.mill();
    return mill && this.standings.of(mill);
  });
  /** Undefined while there is nothing to keep in step. */
  private readonly seen = computed(() => this.look());
  private readonly state = signal<SyncState | undefined>(undefined);
  /** Where its burrs last were at rest. */
  private readonly standsAt = computed(() => this.state()?.grind_size?.at);

  /** What the brew says of its grinder; undefined for nothing. */
  public readonly view = keptView(() => this.say());

  /** What was seen when it was last worked on. */
  private last: Seen | undefined;
  /** Counts the times it began; what belongs to an earlier one changes nothing more. */
  private run = 0;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private heldMill: string | undefined;
  private isOver = false;

  public constructor() {
    effect(() => {
      const isActive = this.isActive();
      const mill = this.mill();
      untracked(() =>
        this.hold(
          isActive,
          mill && storedGrinder(mill) ? mill.config.uuid : '',
        ),
      );
    });
    // Before the values, as it is told that it is connected first.
    this.announceStanding();
    effect(() => {
      const seen = this.seen();
      untracked(() => this.follow(seen));
    });
    inject(DestroyRef).onDestroy(() => {
      this.isOver = true;
      this.end();
      this.connection.release(this);
    });
  }

  public attach(host: GrinderSyncHost): void {
    this.host.set(host);
  }

  /** The user takes the grind size at which the grinder stands. */
  public take(): void {
    this.step(taken);
  }

  /** Sends the value of this field once more. */
  public retry(field: SentField): void {
    this.step((state, input) => entered(state, field, input));
  }

  /** The user asks for the grinder, also after he has disconnected it. */
  public async connect(): Promise<void> {
    await this.access.ask();
    // The brew may have begun, or be closed, while the phone asked.
    if (!this.isOver && this.isActive()) {
      await this.connection.connect(this.host().mill());
    }
  }

  private look(): Seen | undefined {
    const host = this.host();
    const mill = this.mill();
    const device = this.devices.grinder();
    if (
      !mill ||
      !device ||
      !isGrinderOf(mill, { id: device.device_id, name: device.device_name })
    ) {
      return undefined;
    }
    const scale = grindScaleOf(mill);
    const typing = host.typing();
    const limits = device.limits();
    const values = host.values();
    const cleared = host.cleared();
    const reading = toldValues(device.reading(), scale);
    const standsAt = this.standsAt() ?? reading.grind_size;
    const fields = takesPart(mill, host.shown()).map((field) => [
      field,
      {
        ...formValue(field, values[field], scale, standsAt),
        isCleared: cleared.has(field),
        isHeld: typing === field,
      },
    ]);
    return {
      device,
      mill: mill.config.uuid,
      typing,
      input: {
        fields: Object.fromEntries(fields) as SyncInput['fields'],
        reading,
        limits: { mill_speed: limits.speed, mill_feed: limits.feed },
        takesValues: device.takesValues(),
        isTurning: device.isTurning(),
      },
    };
  }

  private say(): SyncView | undefined {
    const mill = this.mill();
    if (!mill) {
      return undefined;
    }
    const { standing } = this.told();
    if (standing !== 'connected') {
      return awayView(mill, standing);
    }
    const state = this.state();
    const seen = this.seen();
    return state && seen
      ? syncView(state, seen.input)
      : { line: { kind: 'connected' }, waitsForNeutral: false, notes: {} };
  }

  /** After the start the grinder stays connected, so that the way back goes on with it. */
  private hold(isActive: boolean, mill: string): void {
    if (isActive) {
      this.heldMill = mill;
      this.connection.hold(this, mill, 'before');
    } else if (this.heldMill !== undefined) {
      this.connection.hold(this, this.heldMill, 'running');
    }
  }

  private follow(now: Seen | undefined): void {
    const { last } = this;
    if (!now || last?.device !== now.device || last.mill !== now.mill) {
      this.end();
    }
    this.last = now;
    if (!now) {
      return;
    }
    if (!this.state()) {
      this.do(begun(now.input));
    } else if (
      last.input.takesValues === false &&
      now.input.takesValues !== false
    ) {
      this.step(ready);
    }
    for (const field of SYNC_FIELDS) {
      this.followForm(field, last, now);
      this.followGrinder(field, last, now);
    }
    this.step(goOn);
  }

  /** A value counts once its field is left, and after the last of several steps. */
  private followForm(
    field: SyncField,
    last: Seen | undefined,
    now: Seen,
  ): void {
    const value = now.input.fields[field]?.value;
    if (now.typing === field || value === this.state()[field]?.value) {
      this.clear('steps', field);
      return;
    }
    const enter = () =>
      this.step((state, input) => entered(state, field, input));
    if (!isSentField(field) || last?.typing === field) {
      this.clear('steps', field);
      enter();
    } else if (
      !this.isWaiting('steps', field) ||
      value !== last?.input.fields[field]?.value
    ) {
      this.later('steps', field, STEPS_MS, enter);
    }
  }

  /** What the grinder tells counts once it is at rest, or at once where it was asked for. */
  private followGrinder(
    field: SyncField,
    last: Seen | undefined,
    now: Seen,
  ): void {
    const { reading, isTurning } = now.input;
    const told = reading[field];
    const one = this.state()[field];
    const turn = () => this.step((state, input) => turned(state, field, input));
    if (one?.stand === 'sent' && told === one.sent) {
      this.clear('rest', field);
      turn();
    } else if (
      told === undefined ||
      told === one?.at ||
      (isTurning && !isSentField(field))
    ) {
      this.clear('rest', field);
    } else if (
      !this.isWaiting('rest', field) ||
      told !== last?.input.reading[field]
    ) {
      this.later('rest', field, REST_MS, turn);
    }
  }

  private step(rule: (state: SyncState, input: SyncInput) => SyncStep): void {
    const state = untracked(this.state);
    const seen = untracked(this.seen);
    // After the start, `seen` is gone before the effect has ended it.
    if (state && seen?.device === this.last?.device) {
      this.do(rule(state, this.withSteps(seen.input)));
    }
  }

  private do({ state, put, send, reached }: SyncStep): void {
    this.state.set(state);
    for (const field of SYNC_FIELDS) {
      const stand = state[field]?.stand;
      if (stand !== 'sending' && stand !== 'sent') {
        this.clear('answer', field);
      }
    }
    if (send) {
      this.send(send);
    }
    if (put) {
      this.put(put);
    }
    if (reached) {
      this.announcer.announce(
        this.text('GRINDER_SYNC.BREW_FORM_GRIND_SIZE_REACHED_SCREEN_READER'),
      );
    }
  }

  private send(values: SyncStep['send']): void {
    const { run } = this;
    for (const field of Object.keys(values) as SentField[]) {
      this.later('answer', field, ANSWER_MS, () =>
        this.step((state, input) => overdue(state, field, input)),
      );
      void this.last.device
        .write({ [SENT_AS[field]]: values[field] })
        .then((ok) => {
          if (run === this.run) {
            this.step((state, input) =>
              answered(state, { [field]: values[field] }, ok, input),
            );
          }
        });
    }
  }

  private put(values: SyncStep['put']): void {
    const scale = grindScaleOf(untracked(this.mill));
    const { grind_size, ...rest } = values;
    untracked(this.host).put({
      ...(grind_size !== undefined && {
        grind_size: formatGrind(grind_size, scale),
      }),
      ...rest,
    });
    const shown = (value: number) =>
      numberText(value, untracked(this.language), { max: 2 });
    if (grind_size !== undefined) {
      this.announcer.announce(
        this.text('GRINDER_SYNC.BREW_FORM_GRIND_SIZE_TAKEN_SCREEN_READER', {
          grindSizeInMicrons: shown(grind_size),
        }),
      );
    }
    if (rest.mill_speed !== undefined) {
      this.announcer.announce(
        this.text('GRINDER_SYNC.BREW_FORM_SPEED_TAKEN_SCREEN_READER', {
          revolutionsPerMinute: shown(rest.mill_speed),
        }),
      );
    }
    if (rest.mill_feed !== undefined) {
      this.announcer.announce(
        this.text('GRINDER_SYNC.BREW_FORM_BEAN_FEED_TAKEN_SCREEN_READER', {
          beanFeed: shown(rest.mill_feed),
        }),
      );
    }
  }

  /** That the grinder comes, goes or cannot be reached; the line shows it without a word. */
  private announceStanding(): void {
    let before:
      { readonly mill: string; readonly standing: string } | undefined;
    effect(() => {
      const mill = this.mill();
      const told = this.told();
      const last = before?.mill === mill?.config.uuid ? before : undefined;
      before = told && { mill: mill.config.uuid, standing: told.standing };
      if (!last || last.standing === before.standing) {
        return;
      }
      const params = { grinderName: mill.name };
      let said = '';
      if (told.standing === 'connected') {
        said = this.text(
          'GRINDER_SYNC.BREW_FORM_GRINDER_CONNECTED_SCREEN_READER',
          params,
        );
      } else if (told.standing === 'unreachable') {
        said = this.text(
          'GRINDER_SYNC.BREW_FORM_GRINDER_UNREACHABLE_SCREEN_READER',
          params,
        );
      } else if (told.standing === 'away' && last.standing === 'connected') {
        said = this.text(
          'GRINDER_SYNC.BREW_FORM_GRINDER_DISCONNECTED_SCREEN_READER',
          params,
        );
      } else if (told.blocked) {
        said = this.text(told.said);
      }
      untracked(() => this.announcer.announce(said));
    });
  }

  /** A field that is stepped through is in use as one that is typed in. */
  private withSteps(input: SyncInput): SyncInput {
    const fields: Partial<Record<SyncField, SyncInput['fields'][SyncField]>> = {
      ...input.fields,
    };
    for (const field of SYNC_FIELDS) {
      if (fields[field] && this.isWaiting('steps', field)) {
        fields[field] = { ...fields[field], isHeld: true };
      }
    }
    return { ...input, fields };
  }

  private later(
    kind: TimerKind,
    field: SyncField,
    ms: number,
    then: () => void,
  ): void {
    this.clear(kind, field);
    const key = `${kind} ${field}`;
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        then();
      }, ms),
    );
  }

  private isWaiting(kind: TimerKind, field: SyncField): boolean {
    return this.timers.has(`${kind} ${field}`);
  }

  private clear(kind: TimerKind, field: SyncField): void {
    const key = `${kind} ${field}`;
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
  }

  private end(): void {
    this.run++;
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.last = undefined;
    this.state.set(undefined);
  }
}
