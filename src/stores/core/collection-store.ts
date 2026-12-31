import { computed, Signal } from '@angular/core';

import { Observable } from 'rxjs';

import type {
  StorageChanges,
  StorageChangesResult,
} from '../../classes/storageClass';
import type { UILog } from '../../services/uiLog';
import { DeepReadonly, freezeInDev, jsonCopy } from './read-only';
import {
  collectionVersion,
  readSettled,
  StoreHub,
  writesInTurn,
} from './store-hub';
import { isStoredObject } from './stored-entry-fields';

/** What a store reads from a legacy collection; every `StorageClass` has it. */
export interface StoreSource {
  /** The entries in their stored form and order, only read. */
  getRawEntries(): readonly unknown[];
  /** Emits after every change of the collection. */
  attachOnEvent(): Observable<unknown>;
  /** Settles once the collection has been read, or could not be. */
  storageReady(): Promise<unknown>;
  /** Whether the stored entries were read. */
  isRead(): boolean;
  /**
   * Saves the changes with one write. When the save fails, the entries in
   * memory are the ones from before and the user has been told.
   */
  applyChanges<E>(changes: StorageChanges<E>): Promise<StorageChangesResult<E>>;
}

/** What every stored entry has. */
export interface StoredEntry {
  readonly config: { readonly uuid: string };
}

/** The writes of `CollectionStore.change`; uuids for the entries to remove. */
export interface EntryChanges<T> {
  readonly add?: readonly T[];
  readonly update?: readonly T[];
  readonly remove?: readonly string[];
  /** Entries that come back with their uuid after they were removed. */
  readonly restore?: readonly T[];
}

interface Snapshot<T> {
  readonly entries: readonly DeepReadonly<T>[];
  /** `JSON.stringify` of each stored entry, in the same order. */
  readonly prints: readonly string[];
  /** The stored objects the entries were read from, in the same order. */
  readonly stored: readonly unknown[];
}

/** The uuids changed since the last read, or all entries. */
type Changed = Set<unknown> | 'all';

/**
 * The entries of one collection for new code: read-only plain data behind a
 * signal. Stored entries that are no objects are left out. The storage stays
 * the source of truth: the store writes only through it, and legacy code
 * keeps writing through the `ui*Storage` services.
 *
 * Every change of the collection, whoever made it, makes the next read
 * compare the stored entries with the previous ones by their JSON text: an
 * entry that did not change keeps its object, so `===` tells whether an
 * entry changed, and several changes before a read cost one comparison.
 * When the changes named their entries, only those and stored objects that
 * are new are compared; the others are the same objects as before.
 */
export class CollectionStore<T extends StoredEntry> {
  private readonly version: Signal<number>;
  private readonly snapshot: Signal<Snapshot<T>>;
  private skipped = 0;
  /**
   * Writes of the store run one after the other, so each one starts from
   * what the one before saved: two quick taps on a toggle end where they
   * began. None starts while the stores reload: `entries` still holds the
   * data from before.
   */
  protected readonly inTurn: <R>(write: () => Promise<R>) => Promise<R>;
  private changed: Changed = 'all';

  /**
   * In stored order. Empty until the collection has been read; while it is
   * read anew, the entries read before.
   */
  public readonly entries: Signal<readonly DeepReadonly<T>[]>;

  /** Whether `entries` holds a read collection, not the empty start. */
  public readonly isRead: Signal<boolean>;

  /**
   * Emits after every change of the collection, before `entries` is read
   * again. Only for legacy code that has to act before a view shows the
   * change.
   */
  public readonly changes: Observable<unknown>;

  /**
   * @param ingest turns the JSON text of a stored entry into the entry this
   *   store hands out; the text is a copy, so nothing is shared with storage.
   * @param toStored turns an entry into the form its storage writes.
   */
  public constructor(
    private readonly source: StoreSource,
    private readonly ingest: (json: string) => T,
    private readonly uiLog: Pick<UILog, 'error'>,
    private readonly toStored: (entry: T) => unknown,
    hub: StoreHub,
  ) {
    this.inTurn = writesInTurn(hub);
    // Before the version counts the change, so a read after it knows it.
    // Stores live as long as the app, so there is nothing to unsubscribe.
    source.attachOnEvent().subscribe((event) => this.noteChange(event));
    this.version = collectionVersion(source);
    const empty: Snapshot<T> = { entries: [], prints: [], stored: [] };
    this.snapshot = readSettled(
      hub,
      source,
      this.version,
      (previous) => {
        const snapshot = reconcile(
          previous ?? empty,
          this.storedObjects(),
          this.ingest,
          this.changed,
        );
        this.changed = new Set();
        return snapshot;
      },
      empty,
    );
    this.entries = computed(() => this.snapshot().entries);
    this.isRead = readSettled(hub, source, this.version, () => true, false);
    this.changes = source.attachOnEvent();
  }

  /**
   * Stores a new entry. The storage gives it its uuid and time, as for
   * legacy code. Resolves the uuid, or undefined when it was not saved.
   */
  public add(entry: T): Promise<string | undefined> {
    return this.inTurn(async () => {
      const { saved, added } = await this.source.applyChanges({
        add: [this.toStored(entry)],
      });
      return saved ? (added[0] as StoredEntry).config.uuid : undefined;
    });
  }

  /**
   * Changes the entry with this uuid: `change` gets a copy of it as it is
   * when the writes before have ended. Resolves whether it was saved; when
   * not, nothing changed.
   */
  public update(uuid: string, change: (draft: T) => void): Promise<boolean> {
    return this.inTurn(async () => {
      const entry = this.find(uuid, 'update');
      if (!entry) {
        return false;
      }
      const draft = JSON.parse(JSON.stringify(entry)) as T;
      change(draft);
      const { saved } = await this.source.applyChanges({
        update: [this.toStored(draft)],
      });
      return saved;
    });
  }

  /**
   * Puts the entries `build` returns in place of the stored ones with their
   * uuids, with one save. `build` gets the entries as they are when the
   * writes before have ended. Resolves whether all of them were saved; when
   * not, nothing changed. With no entries to put, nothing is written.
   */
  public replace(
    build: (entries: readonly DeepReadonly<T>[]) => readonly T[],
  ): Promise<boolean> {
    return this.inTurn(async () => {
      const replacements = build(this.entries());
      if (!replacements.length) {
        return true;
      }
      const { saved } = await this.source.applyChanges({
        update: replacements.map((entry) => this.toStored(entry)),
      });
      return saved;
    });
  }

  /**
   * Adds, replaces and removes the entries `build` returns, with one save.
   * `build` gets the entries as they are when the writes before have ended;
   * returning undefined writes nothing and resolves as not saved. Resolves
   * the uuids the added entries got, in their order; when not saved,
   * nothing changed.
   */
  public change(
    build: (entries: readonly DeepReadonly<T>[]) => EntryChanges<T> | undefined,
  ): Promise<{ saved: boolean; added: string[] }> {
    return this.inTurn(async () => {
      const changes = build(this.entries());
      if (!changes) {
        return { saved: false, added: [] };
      }
      const stored = (entries: readonly T[] | undefined) =>
        (entries ?? []).map((entry) => this.toStored(entry));
      const { saved, added } = await this.source.applyChanges({
        add: stored(changes.add),
        update: stored(changes.update),
        remove: changes.remove ?? [],
        restore: stored(changes.restore),
      });
      return {
        saved,
        added: saved
          ? added.map((entry) => (entry as StoredEntry).config.uuid)
          : [],
      };
    });
  }

  /**
   * Removes the entry with this uuid. Resolves whether it was saved. When
   * `keep` holds, checked in the turn of the removal right before it, the
   * entry stays and nothing is written.
   */
  public remove(uuid: string, keep?: () => boolean): Promise<boolean> {
    return this.inTurn(async () => {
      if (!this.find(uuid, 'remove') || keep?.()) {
        return false;
      }
      return (await this.source.applyChanges({ remove: [uuid] })).saved;
    });
  }

  private find(uuid: string, action: string): DeepReadonly<T> | undefined {
    const entry = this.entries().find((stored) => stored.config.uuid === uuid);
    if (!entry) {
      this.uiLog.error(`Store - ${action} - ${uuid} not found, nothing saved`);
    }
    return entry;
  }

  /**
   * An event without uuids, as after a backfill that changes stored objects
   * in place or a new read, concerns every entry.
   */
  private noteChange(event: unknown): void {
    const uuids = (event as { uuids?: unknown } | null)?.uuids;
    if (this.changed === 'all' || !Array.isArray(uuids) || uuids.length === 0) {
      this.changed = 'all';
      return;
    }
    for (const uuid of uuids) {
      this.changed.add(uuid);
    }
  }

  /**
   * The stored entries without those that are no objects. A broken entry
   * stays in the storage as it is; here it would make every read throw and
   * hide the whole collection.
   */
  private storedObjects(): readonly unknown[] {
    const raw = this.source.getRawEntries();
    const objects = raw.filter(isStoredObject);
    const skipped = raw.length - objects.length;
    // Only when the number changes, not with every read. The entries
    // themselves are user data and stay out of the log.
    if (skipped !== this.skipped) {
      this.skipped = skipped;
      if (skipped > 0) {
        this.uiLog.error(
          `Store skipped ${skipped} stored entries that are no objects`,
        );
      }
    }
    return objects;
  }
}

/**
 * The snapshot of the stored entries `raw`, built from the previous one. A
 * stored object that is still there and not named in `changed` keeps its
 * entry without being compared. Of the others only new and changed entries
 * are ingested; an entry that is still there keeps its object, also when it
 * moved. When nothing changed, `previous` itself is returned.
 */
function reconcile<T extends StoredEntry>(
  previous: Snapshot<T>,
  raw: readonly unknown[],
  ingest: (json: string) => T,
  changed: Changed,
): Snapshot<T> {
  const kept = keptPositions(previous.stored, raw, changed);
  let unused: Map<string, DeepReadonly<T>[]> | undefined;
  const prints: string[] = [];
  const entries = raw.map((stored, i) => {
    const at = kept[i];
    if (at !== undefined) {
      prints.push(previous.prints[at]);
      return previous.entries[at];
    }
    unused ??= unusedEntries(previous, new Set(kept));
    const print = JSON.stringify(stored);
    prints.push(print);
    return unused.get(print)?.shift() ?? freezeInDev(ingest(print));
  });
  const unchanged =
    entries.length === previous.entries.length &&
    entries.every((entry, i) => entry === previous.entries[i]);
  if (unchanged) {
    // New objects with the same content are compared no more next time.
    return raw.every((stored, i) => stored === previous.stored[i])
      ? previous
      : { ...previous, stored: raw };
  }
  // The list is frozen as well: sorted in place, it would no longer match
  // the prints. Its entries are read-only already.
  freezeInDev(entries);
  return { entries, prints, stored: raw };
}

/** For each of `raw`, where its object was in `before`, unless it changed. */
function keptPositions(
  before: readonly unknown[],
  raw: readonly unknown[],
  changed: Changed,
): (number | undefined)[] {
  if (changed === 'all') {
    return [];
  }
  const positions = new Map(before.map((stored, i) => [stored, i]));
  return raw.map((stored) => {
    if (changed.has((stored as Partial<StoredEntry>).config?.uuid)) {
      return undefined;
    }
    const at = positions.get(stored);
    // An object stored twice keeps its entry once.
    positions.delete(stored);
    return at;
  });
}

/** The previous entries by their print, without those at `kept`. */
function unusedEntries<T>(
  previous: Snapshot<T>,
  kept: ReadonlySet<number | undefined>,
): Map<string, DeepReadonly<T>[]> {
  const unused = new Map<string, DeepReadonly<T>[]>();
  previous.prints.forEach((print, i) => {
    if (kept.has(i)) {
      return;
    }
    const known = unused.get(print);
    if (known) {
      known.push(previous.entries[i]);
    } else {
      unused.set(print, [previous.entries[i]]);
    }
  });
  return unused;
}

/**
 * The change of `CollectionStore.update` that archives an entry (`true`) or
 * brings it back (`false`).
 */
export function finishedAs(
  finished: boolean,
): (entry: { finished: boolean }) => void {
  return (entry) => {
    entry.finished = finished;
  };
}

/**
 * The change of `CollectionStore.update` that writes the fields a form
 * changed onto the entry as it is stored then, so a change made elsewhere
 * since the form opened stays. The change info stays the stored one and is
 * counted up by the storage.
 */
export function withFields<T extends StoredEntry>(
  fields: Partial<T>,
): (entry: T) => void {
  const changed = jsonCopy(fields);
  delete (changed as { config?: unknown }).config;
  return (entry) => {
    Object.assign(entry, changed);
  };
}
