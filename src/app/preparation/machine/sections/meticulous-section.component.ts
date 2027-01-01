import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { MachineLink } from '../../../../services/machine-link.service';
import { languageTag } from '../../../../stores/core/number-text';
import { pluralKey } from '../../../../stores/core/plural-key';
import { DeepReadonly } from '../../../../stores/core/read-only';

type ProfilesState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unreachable' }
  | { readonly kind: 'loaded'; readonly count: number; readonly at: string };

/**
 * The profiles of a Meticulous: how many the machine holds, read when the
 * page opens, for a new address and on "Refresh". The profile of a shot is
 * chosen in the brew.
 */
@Component({
  selector: 'app-machine-meticulous-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, DetailGroupComponent],
  styleUrl: './machine-section.scss',
  template: `
    <app-detail-group
      rows
      icon="beanconqueror-nodo-chart-line-multiple"
      [heading]="'PREPARATION_MACHINE_PROFILES' | translate"
    >
      <div class="entry">
        <span class="words" id="meticulous-profiles">
          <span class="name" role="status">{{
            countKey() | translate: { count: count() }
          }}</span>
          <span class="hint">{{ noteKey() | translate: { time: at() } }}</span>
        </span>
        <button
          type="button"
          class="bq-outline-pill bq-outline-pill-key quiet"
          aria-describedby="meticulous-profiles"
          [attr.aria-disabled]="loading() || null"
          [attr.aria-label]="
            'MACHINE_PAGE.PROFILES_REFRESH_SCREEN_READER' | translate
          "
          (click)="tapped()"
        >
          {{ 'PREPARATION_MACHINE_PROFILES_REFRESH' | translate }}
        </button>
      </div>
      <p class="note below">{{ 'MACHINE_PAGE.PROFILE_IN_BREW' | translate }}</p>
    </app-detail-group>
  `,
})
export class MachineMeticulousSectionComponent {
  private readonly link = inject(MachineLink);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();

  /** Whether the machine answered; undefined while it is asked. */
  public readonly reached = output<boolean | undefined>();

  private readonly url = computed(
    () => this.preparation().connectedPreparationDevice.url,
  );
  private readonly state = signal<ProfilesState>({ kind: 'loading' });
  protected readonly loading = computed(() => this.state().kind === 'loading');
  protected readonly count = computed(() => {
    const state = this.state();
    return state.kind === 'loaded' ? state.count : 0;
  });
  protected readonly at = computed(() => {
    const state = this.state();
    return state.kind === 'loaded' ? state.at : '';
  });
  protected readonly countKey = computed(() => {
    const count = this.count();
    if (count === 0) {
      return 'PREPARATION_MACHINE_PROFILES_NONE';
    }
    return pluralKey(
      'PREPARATION_MACHINE_PROFILES',
      count,
      this.translate.getCurrentLang() ?? 'en',
    );
  });
  protected readonly noteKey = computed(() => {
    switch (this.state().kind) {
      case 'loading':
        return 'PREPARATION_MACHINE_PROFILES_LOADING';
      case 'unreachable':
        return 'PREPARATION_MACHINE_PROFILES_UNREACHABLE';
      default:
        return 'PREPARATION_MACHINE_PROFILES_AT';
    }
  });

  public constructor() {
    effect(() => {
      this.url();
      untracked(() => void this.refresh());
    });
  }

  protected tapped(): void {
    if (!this.loading()) {
      void this.refresh();
    }
  }

  public async refresh(): Promise<void> {
    const url = this.url();
    this.state.set({ kind: 'loading' });
    this.reached.emit(undefined);
    const count = await this.link.profileCount(this.preparation());
    // The answer of an address left behind, or of a page left behind.
    if (this.destroyRef.destroyed || url !== this.url()) {
      return;
    }
    this.reached.emit(count !== undefined);
    this.state.set(
      count === undefined
        ? { kind: 'unreachable' }
        : {
            kind: 'loaded',
            count,
            at: new Intl.DateTimeFormat(
              languageTag(this.translate.getCurrentLang() || 'en'),
              {
                hour: '2-digit',
                minute: '2-digit',
              },
            ).format(new Date()),
          },
    );
  }
}
