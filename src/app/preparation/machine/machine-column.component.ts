import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';

import { leadUpWithHardwareBack } from '../../../classes/angular/lead-one-level-up';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { SanremoLibraryPage } from '../../sanremo/sanremo-library.page';
import { SanremoProfilePage } from '../../sanremo/sanremo-profile.page';
import { SanremoProfilesPage } from '../../sanremo/sanremo-profiles.page';
import { preparationMachineLink } from '../preparation-detail-page/preparation-detail-link';
import { MACHINE_PLACE, MachinePlace } from './machine-way';
import { MachinePage } from './machine.page';
import { SanremoSchedulePage } from './sanremo/sanremo-schedule.page';

type Kind = 'machine' | 'schedule' | 'profiles' | 'library' | 'profile';

function kindOf([, , part, what, which]: readonly string[]): Kind {
  if (part === 'machine') {
    return what === 'schedule' ? 'schedule' : 'machine';
  }
  return which === undefined
    ? 'profiles'
    : which === 'library'
      ? 'library'
      : 'profile';
}

interface Shown {
  readonly key: string;
  readonly kind: Kind;
  readonly path: readonly string[];
}

/**
 * The page of a machine and those below it in the right column beside the list of the
 * methods. A page that another one covers stays as it is, so Back finds it where it was left.
 */
@Component({
  selector: 'app-machine-column',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MachinePage,
    SanremoLibraryPage,
    SanremoProfilePage,
    SanremoProfilesPage,
    SanremoSchedulePage,
  ],
  providers: [{ provide: MACHINE_PLACE, useExisting: MachineColumnComponent }],
  styles: `
    :host,
    .page {
      position: absolute;
      inset: 0;
    }
  `,
  template: `
    @for (page of pages(); track page.key; let last = $last) {
      <div class="page" [hidden]="!last">
        @switch (page.kind) {
          @case ('machine') {
            <app-machine-page class="ion-page" />
          }
          @case ('schedule') {
            <app-sanremo-schedule-page class="ion-page" />
          }
          @case ('profiles') {
            <app-sanremo-profiles-page class="ion-page" />
          }
          @case ('library') {
            <app-sanremo-library-page class="ion-page" />
          }
          @case ('profile') {
            <app-sanremo-profile-page class="ion-page" />
          }
        }
      </div>
    }
  `,
})
export class MachineColumnComponent implements MachinePlace {
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The uuid of the method. */
  public readonly uuid = input.required<string>();
  /** Back from the page of the machine, or there is no machine any more. */
  public readonly closed = output();

  /** They begin anew with each method. */
  private readonly paths = linkedSignal<readonly (readonly string[])[]>(() => [
    preparationMachineLink(this.uuid()),
  ]);
  protected readonly pages = computed((): Shown[] =>
    this.paths().map((path) => ({
      key: path.join('/'),
      kind: kindOf(path),
      path,
    })),
  );
  public readonly path = computed(() => this.paths().at(-1) ?? []);
  /** What had the focus as a page was covered. */
  private readonly left = new Map<string, HTMLElement>();

  public constructor() {
    // The pages are no routes here, so Android back would leave the whole list.
    leadUpWithHardwareBack(
      () => true,
      () => this.back(),
    );
    effect(() => {
      this.uuid();
      untracked(() => this.focusTitle());
    });
  }

  public open(path: readonly string[]): void {
    const key = path.join('/');
    const at = this.pages().findIndex((page) => page.key === key);
    if (at >= 0) {
      this.backTo(at);
      return;
    }
    const focused =
      this.host.nativeElement.querySelector<HTMLElement>(':focus');
    if (focused) {
      this.left.set(this.path().join('/'), focused);
    }
    this.paths.update((paths) => [...paths, path]);
    this.focusTitle();
  }

  public back(): void {
    if (this.paths().length > 1) {
      this.backTo(this.paths().length - 2);
    } else {
      this.close();
    }
  }

  public close(): void {
    this.closed.emit();
  }

  private backTo(at: number): void {
    this.paths.update((paths) => paths.slice(0, at + 1));
    const row = this.left.get(this.path().join('/'));
    focusAfterRender(this.injector, () =>
      row?.isConnected ? row : this.title(),
    );
  }

  private focusTitle(): void {
    focusAfterRender(this.injector, () => this.title());
  }

  private title(): HTMLElement | null {
    return this.host.nativeElement.querySelector(
      '.page:not([hidden]) app-header :is(h1, h2)',
    );
  }
}
