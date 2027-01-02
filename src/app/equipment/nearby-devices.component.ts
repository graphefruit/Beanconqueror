import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline, chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, retry, Subscription, takeUntil, timer } from 'rxjs';

import { BusyMarkComponent } from '../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../components/ui/detail/detail-group.component';
import { Announcer } from '../../services/a11y/announcer.service';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { appText } from '../../services/i18n/app-language';
import { SearchAccess } from '../../services/search-access.service';
import { SearchBlocked } from '../../stores/settings/search-blocked-rules';
import { MachineProblemComponent } from '../preparation/machine/machine-problem.component';

/** How long the devices are searched for, also where other searches come between. */
const SEARCH_MS = 60_000;
/** How long another search that took over the scan keeps it at least. */
const SEARCH_ON_MS = 3000;

/** A device the Bluetooth search found. */
export interface NearbyDevice {
  readonly id: string;
  readonly name: string;
}

/**
 * How it stands with the device that was pressed: `silent` is connected without a
 * value, `lost` was connected and is not any more.
 */
export type NearbyState =
  'none' | 'connecting' | 'connected' | 'silent' | 'failed' | 'lost';

/** What went wrong with the device that was pressed; keys, with `name` in the text. */
interface NearbyFailure {
  readonly title: string;
  readonly text: string;
}

/** A device found, with what it says below the name of its kind. */
interface FoundRow<D> {
  readonly device: D;
  readonly note: string;
}

/** The words for one kind of device, as keys. */
export interface NearbyTexts {
  readonly searchHint: string;
  readonly severalHint: string;
  readonly nothingTitle: string;
  readonly nothingItems: readonly string[];
  /** With the `name` of the device. */
  readonly connecting: string;
  readonly connectingAside?: string;
  readonly failed: NearbyFailure;
  /** For a kind that counts as connected with its first value only. */
  readonly silent?: NearbyFailure;
  /** Search for another one; without it only a new search helps and stands alone. */
  readonly other?: string;
  /** How many were found. */
  readonly found: (count: number, language: string) => string;
}

/**
 * The step in which a device is searched for over Bluetooth: what the search
 * finds, and how it goes with the one that was pressed. The wizard connects
 * it (`picked`) and tells how it stands (`state`); while that is none or has
 * been cancelled, the devices found stay to choose from.
 */
@Component({
  selector: 'app-nearby-devices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonIcon,
    BusyMarkComponent,
    DetailGroupComponent,
    MachineProblemComponent,
  ],
  styleUrls: ['./nearby-devices.component.scss'],
  template: `
    <app-detail-group
      icon="bluetooth-outline"
      [rows]="rowsShown()"
      [heading]="'PREPARATION_MACHINE_NEARBY' | translate"
    >
      @switch (shown()) {
        @case ('connecting') {
          <div class="busy">
            <app-busy-mark />
            <span class="words" role="status">
              {{ texts().connecting | translate: { name: wholeName() } }}
              @if (longest(); as seconds) {
                <span class="hint">{{
                  'MACHINE_CONNECT.AT_MOST' | translate: { seconds }
                }}</span>
              }
            </span>
            <button
              type="button"
              class="bq-outline-pill bq-outline-pill-key cancel"
              (click)="cancel()"
            >
              {{ 'CANCEL' | translate }}
            </button>
          </div>
        }
        @case ('problem') {
          @if (texts().other; as other) {
            <app-machine-problem
              plain
              [title]="failure().title | translate"
              [text]="failure().text | translate: { name: name() }"
              [action]="'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate"
              [second]="other | translate"
              (act)="tryAgain()"
              (actSecond)="searchOther()"
            />
          } @else {
            <app-machine-problem
              plain
              [title]="failure().title | translate"
              [text]="failure().text | translate: { name: name() }"
              [action]="'PREPARATION_MACHINE_SEARCH_AGAIN' | translate"
              (act)="searchOther()"
            />
          }
        }
        @default {
          @if (foundRows().length > 0) {
            <ul
              [attr.aria-label]="'PREPARATION_MACHINE_FOUND_GROUP' | translate"
            >
              @for (row of foundRows(); track row.device.id) {
                @let device = row.device;
                <li>
                  <button
                    type="button"
                    class="entry"
                    [attr.data-device]="device.id"
                    (click)="pick(device)"
                  >
                    @if (!largeText()) {
                      <ion-icon name="bluetooth-outline" aria-hidden="true" />
                    }
                    <span class="words">
                      <span class="name">{{ device.name || device.id }}</span>
                      <span class="hint">{{ kindName() }}</span>
                      @if (row.note) {
                        <span class="visually-hidden">, </span>
                        <span class="hint">{{ row.note }}</span>
                      }
                      <span class="visually-hidden"
                        >,
                        {{ 'PREPARATION_MACHINE_NEXT_STEP' | translate }}</span
                      >
                    </span>
                    <ion-icon
                      class="arrow"
                      name="chevron-forward-outline"
                      [flipRtl]="true"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              }
            </ul>
          }
          @if (reason(); as reason) {
            <app-machine-problem
              plain
              [title]="reason.title | translate"
              [text]="reason.text | translate"
              [action]="reason.button | translate"
              [second]="
                reason.settingsToo && access.settingsReachable()
                  ? ('SCAN_OPEN_SETTINGS' | translate)
                  : ''
              "
              (act)="act(reason)"
              (actSecond)="access.openSettings()"
            />
          } @else if (nothingFound()) {
            <app-machine-problem
              plain
              [title]="texts().nothingTitle | translate"
              [items]="nothingItems()"
              [action]="'PREPARATION_MACHINE_SEARCH_AGAIN' | translate"
              (act)="startSearch()"
            />
          } @else if (searching()) {
            <!-- The same element once the first device is there. -->
            <div
              class="busy"
              role="status"
              [class.alone]="found().length === 0"
              [class.below]="found().length > 0"
            >
              @if (found().length === 0) {
                <app-busy-mark look="logo" size="large" />
              } @else {
                <app-busy-mark />
              }
              <span class="words">{{
                'PREPARATION_MACHINE_SEARCHING' | translate
              }}</span>
            </div>
          } @else {
            <div class="part" [class.below]="found().length > 0">
              <button
                type="button"
                class="bq-outline-pill bq-outline-pill-key"
                (click)="startSearch()"
              >
                {{ 'PREPARATION_MACHINE_SEARCH_AGAIN' | translate }}
              </button>
            </div>
          }
        }
      }
    </app-detail-group>
    @if (aside(); as aside) {
      <p class="aside">{{ aside | translate }}</p>
    }
  `,
})
export class NearbyDevicesComponent<
  D extends NearbyDevice = NearbyDevice,
> implements OnInit {
  protected readonly access = inject(SearchAccess);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** What kind of device it is, below the name of each. */
  public readonly kindName = input.required<string>();
  public readonly texts = input.required<NearbyTexts>();
  /** What has to be over before the search begins, which is no part of its time. */
  public readonly waitsFor = input<() => Promise<void>>(() =>
    Promise.resolve(),
  );
  /** Searches once for each subscription. */
  public readonly search = input.required<() => Observable<D>>();
  /** How many seconds connecting takes at most, where that is to be told. */
  public readonly longest = input<number>();
  /** A line more for a device found, e.g. whose it is; none for ''. */
  public readonly noteOf = input<(device: D) => string>(() => '');
  public readonly state = input.required<NearbyState>();
  /** With `silent`: what of the phone keeps the one that was pressed from being connected. */
  public readonly stoppedBy = input<SearchBlocked>();
  /** The name of the device that the state is about. */
  public readonly name = input('');
  /** Connect this one. */
  public readonly picked = output<D>();
  public readonly cancelled = output();
  public readonly retried = output();
  /** What had the focus is gone; the title of the page takes it. */
  public readonly focusLost = output();

  protected readonly largeText = largeTextOfApp();
  /** Its hyphens are no places to break it. */
  protected readonly wholeName = computed(() =>
    this.name().replaceAll('-', '\u2011'),
  );
  protected readonly found = signal<readonly D[]>([]);
  protected readonly foundRows = computed((): FoundRow<D>[] => {
    if (this.stoppedBy()) {
      return [];
    }
    const noteOf = this.noteOf();
    return this.found().map((device) => ({ device, note: noteOf(device) }));
  });
  protected readonly searching = signal(false);
  /** Why the search cannot run. */
  protected readonly blocked = signal<SearchBlocked | undefined>(undefined);
  protected readonly reason = computed(
    () => this.stoppedBy() ?? this.blocked(),
  );
  protected readonly nothingFound = signal(false);
  private last?: D;
  private running?: Subscription;
  /** Counts the searches, so one asked before a close or a newer search does not start. */
  private searchRun = 0;
  private isInterrupted = false;

  protected readonly failure = computed(() =>
    this.state() === 'silent' ? this.texts().silent : this.texts().failed,
  );
  protected readonly shown = computed(() => {
    if (this.stoppedBy()) {
      return 'list';
    }
    switch (this.state()) {
      case 'connecting':
        return 'connecting';
      case 'failed':
      case 'silent':
        return 'problem';
      default:
        return 'list';
    }
  });
  protected readonly problemShown = computed(() =>
    this.shown() === 'list'
      ? !!this.reason() || this.nothingFound()
      : this.shown() === 'problem',
  );
  /** Only the search or a reason stands by itself below the heading. */
  protected readonly rowsShown = computed(
    () =>
      !this.problemShown() &&
      (this.shown() !== 'list' || this.found().length > 0),
  );
  protected readonly nothingItems = computed(() =>
    this.texts().nothingItems.map((key) => this.text(key)),
  );
  protected readonly aside = computed(() => {
    if (this.state() === 'connecting') {
      return this.texts().connectingAside ?? '';
    }
    if (this.problemShown()) {
      return '';
    }
    if (this.found().length > 1) {
      return this.texts().severalHint;
    }
    return this.found().length === 0 && this.searching()
      ? this.texts().searchHint
      : '';
  });

  public constructor() {
    addIcons({ bluetoothOutline, chevronForwardOutline });
    inject(DestroyRef).onDestroy(() => this.stopSearch());
    this.access.returned
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.lookAgain());
  }

  public ngOnInit(): void {
    void this.look();
  }

  protected pick(device: D): void {
    this.stopSearch();
    this.last = device;
    this.picked.emit(device);
    this.focus('.cancel');
  }

  /** Back to the devices found. */
  protected cancel(): void {
    this.cancelled.emit();
    this.focus(`[data-device="${CSS.escape(this.last?.id ?? '')}"]`);
  }

  protected tryAgain(): void {
    this.retried.emit();
    this.focus('.cancel');
  }

  protected searchOther(): void {
    this.cancelled.emit();
    this.startSearch();
  }

  /** By a button, which the search takes away. */
  protected startSearch(): void {
    this.focusLost.emit();
    void this.look();
  }

  private async look(): Promise<void> {
    this.stopSearch();
    this.found.set([]);
    this.blocked.set(undefined);
    this.nothingFound.set(false);
    this.searching.set(true);
    const run = this.searchRun;
    const problem = await this.access.ask();
    if (run !== this.searchRun) {
      return;
    }
    if (problem) {
      this.searching.set(false);
      this.blocked.set(this.access.told(problem));
      return;
    }
    await this.waitsFor()();
    if (run !== this.searchRun) {
      return;
    }
    this.running = this.search()()
      .pipe(
        // Another search took over the scan: this one goes on after it.
        retry({ delay: SEARCH_ON_MS }),
        takeUntil(timer(SEARCH_MS)),
      )
      .subscribe({
        next: (device) => this.add(device),
        complete: () => this.endSearch(),
      });
  }

  private add(device: D): void {
    // A search that goes on finds it again.
    if (this.found().some(({ id }) => id === device.id)) {
      return;
    }
    this.found.update((found) => [...found, device]);
    const count = this.found().length;
    const language = this.translate.getCurrentLang() ?? 'en';
    this.announcer.announce(
      this.text(this.texts().found(count, language), { count: String(count) }),
    );
  }

  /** What the reason offers: the settings, or a search that asks before. */
  protected act(blocked: SearchBlocked): void {
    if (blocked.action === 'settings') {
      void this.access.openSettings();
    } else if (this.stoppedBy()) {
      this.searchOther();
    } else {
      this.startSearch();
    }
  }

  /** Back in the app: searches on once nothing stands in the way any more. */
  private async lookAgain(): Promise<void> {
    const blocked = this.blocked();
    const run = this.searchRun;
    if (!blocked) {
      return;
    }
    const problem = await this.access.read();
    if (run !== this.searchRun || blocked !== this.blocked()) {
      return;
    }
    if (problem) {
      this.blocked.set(this.access.told(problem));
    } else {
      await this.look();
    }
  }

  /** Out of sight it would take the scan from what is in sight. */
  public rest(): void {
    this.isInterrupted = this.searching();
    this.stopSearch();
  }

  public comeBack(): void {
    if (this.isInterrupted) {
      this.isInterrupted = false;
      void this.look();
    }
  }

  private endSearch(): void {
    this.searching.set(false);
    if (this.found().length === 0) {
      this.nothingFound.set(true);
    }
  }

  private stopSearch(): void {
    this.searchRun++;
    this.running?.unsubscribe();
    this.running = undefined;
    this.searching.set(false);
  }

  private focus(target: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector(target),
    );
  }
}
