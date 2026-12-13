import {
  computed,
  Directive,
  effect,
  inject,
  Injector,
  Signal,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { NavController } from '@ionic/angular';

import { UIAnalytics } from '../../services/uiAnalytics';

/** An entry an equipment detail page shows. */
export interface DetailEntry {
  readonly config: { readonly uuid: string };
}

/** The tracking of a kind whose detail page reports its opening. */
export interface DetailTracking {
  readonly TITLE: string;
  readonly ACTIONS: { readonly DETAIL: string };
}

/**
 * An equipment detail as a page in the stack of the profile tab: the entry
 * of its route, the sheet "More actions" and the way back to the list. Once
 * the entry is gone, the page closes.
 */
@Directive()
export abstract class EquipmentDetailPage<E extends DetailEntry> {
  protected readonly navController = inject(NavController);
  private readonly injector = inject(Injector);
  private readonly routeUuid =
    inject(ActivatedRoute, { optional: true })?.snapshot.paramMap.get('uuid') ??
    undefined;

  protected readonly menuOpen = signal(false);
  protected readonly entry = computed(() => {
    const uuid = this.shownUuid();
    return this.entries().find((entry) => entry.config.uuid === uuid);
  });

  /** All entries of the kind. */
  protected abstract readonly entries: Signal<readonly E[]>;
  /** The list the page goes back to. */
  protected abstract readonly listRoute: string;
  /** Set where opening the detail is tracked. */
  protected readonly tracking?: DetailTracking;

  protected abstract edit(): Promise<void>;
  /** Shows the sheet "More actions" of `entry`; the role picked. */
  protected abstract pick(entry: E): Promise<string | undefined>;
  /** Carries out `role`; `gone` once the entry has left the list. */
  protected abstract run(
    entry: E,
    role: string | undefined,
    gone: () => void,
  ): Promise<void>;

  public constructor() {
    let shown = false;
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.entry()) {
        shown = true;
      } else if (shown) {
        void this.leave();
      }
    });
  }

  public ionViewWillEnter(): void {
    // Injected only here, so kinds without tracking do not need it.
    if (this.tracking) {
      this.injector
        .get(UIAnalytics)
        .trackEvent(this.tracking.TITLE, this.tracking.ACTIONS.DETAIL);
    }
  }

  /** The uuid of the entry shown; a page takes it from its route. */
  protected shownUuid(): string | undefined {
    return this.routeUuid;
  }

  protected async more(): Promise<void> {
    const entry = this.entry();
    if (!entry) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.pick(entry);
    this.menuOpen.set(false);
    if (role === 'EDIT') {
      await this.edit();
      return;
    }
    await this.run(entry, role, () => void this.leave());
  }

  protected async leave(): Promise<void> {
    await this.navController.navigateBack(this.listRoute);
  }
}
