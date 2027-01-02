import { computed, inject, Service, signal } from '@angular/core';

import { SettingsStore } from '../settings/settings.store';
import { BeanStore } from './bean.store';
import { PackGroupStore } from './pack-group.store';
import { canJoin } from './pack-join-rules';
import { packSuggestions } from './pack-suggestion-rules';

/**
 * What can be joined, and what the app suggests to join, each only of the beans that the
 * settings show: archived ones where they show the archive.
 */
@Service()
export class PackJoinStore {
  private readonly beanStore = inject(BeanStore);
  private readonly packGroups = inject(PackGroupStore);
  private readonly settings = inject(SettingsStore).settings;
  // Apart, so that no other setting compares the names anew.
  private readonly showArchive = computed(
    () => this.settings().show_archived_beans === true,
  );
  private readonly declined = computed(
    () => this.settings().bean_pack_suggestions_declined,
  );

  public readonly beans = computed(() =>
    this.showArchive()
      ? this.beanStore.entries()
      : this.beanStore.entries().filter((bean) => !bean.finished),
  );

  /** Found once per change of the beans. */
  public readonly suggestions = computed(() =>
    packSuggestions(this.beans(), this.declined()),
  );

  /** What the user has put aside, until the app starts again. */
  private readonly putAside = signal<ReadonlySet<string>>(new Set());

  /** Whether there is a suggestion that the user has not put aside. */
  public readonly suggests = computed(() =>
    this.suggestions().some(({ key }) => !this.putAside().has(key)),
  );

  /** Keeps quiet until there is one more suggestion. */
  public putSuggestionsAside(): void {
    this.putAside.set(new Set(this.suggestions().map(({ key }) => key)));
  }

  /** Whether the bag of this bean can be joined with another one. */
  public canJoin(uuid: string): boolean {
    const bean = this.beanStore.byUuid().get(uuid);
    return !!bean && canJoin(this.beans(), this.packGroups.together(bean));
  }
}
