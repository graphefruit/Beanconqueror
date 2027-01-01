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
import { retry, Subscription, takeUntil, timer } from 'rxjs';

import { BusyMarkComponent } from '../../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import {
  FoundMachine,
  MachineLink,
} from '../../../services/machine-link.service';
import { BLUETOOTH_CONNECT_MS } from '../../../services/move2-reading';
import { SearchAccess } from '../../../services/search-access.service';
import { pluralKey } from '../../../stores/core/plural-key';
import { SearchBlocked } from '../../../stores/settings/search-blocked-rules';
import { BluetoothMachineState } from './bluetooth-machine';
import { MachineProblemComponent } from './machine-problem.component';

/** How long the machines are searched for, also where other searches come between. */
const SEARCH_MS = 60_000;
/** How long another search that took over the scan keeps it at least. */
const SEARCH_ON_MS = 3000;

/**
 * Step 2 of the wizard for a machine over Bluetooth: the search, the machines
 * it finds, and how it goes with the one that was pressed. The wizard connects
 * it (`picked`) and tells how it stands (`state`); while that is none or has
 * been cancelled, the machines found stay to choose from.
 */
@Component({
  selector: 'app-machine-nearby',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonIcon,
    BusyMarkComponent,
    DetailGroupComponent,
    MachineProblemComponent,
  ],
  styleUrls: ['./machine-nearby.component.scss'],
  template: `
    <app-detail-group
      icon="bluetooth-outline"
      [rows]="rowsShown()"
      [heading]="'PREPARATION_MACHINE_NEARBY' | translate"
    >
      @switch (state()) {
        @case ('connecting') {
          <div class="busy">
            <app-busy-mark />
            <span class="words" role="status">
              {{
                'MACHINE_CONNECT.CONNECTING' | translate: { name: wholeName() }
              }}
              <span class="hint">{{
                'MACHINE_CONNECT.AT_MOST' | translate: { seconds: longest }
              }}</span>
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
        @case ('failed') {
          <app-machine-problem
            plain
            [title]="'MACHINE_CONNECT.FAILED_TITLE' | translate"
            [text]="'MACHINE_CONNECT.FAILED_TEXT' | translate: { name: name() }"
            [action]="'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate"
            [second]="'MACHINE_CONNECT.OTHER' | translate"
            (act)="tryAgain()"
            (actSecond)="searchOther()"
          />
        }
        @case ('silent') {
          <app-machine-problem
            plain
            [title]="'MACHINE_CONNECT.SILENT_TITLE' | translate"
            [text]="'MACHINE_CONNECT.SILENT_TEXT' | translate: { name: name() }"
            [action]="'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate"
            [second]="'MACHINE_CONNECT.OTHER' | translate"
            (act)="tryAgain()"
            (actSecond)="searchOther()"
          />
        }
        @default {
          @if (found().length > 0) {
            <ul
              [attr.aria-label]="'PREPARATION_MACHINE_FOUND_GROUP' | translate"
            >
              @for (device of found(); track device.id) {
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
                      <span class="hint">{{ machineName() }}</span>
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
          @if (blocked(); as reason) {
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
              [title]="'PREPARATION_MACHINE_ERROR_NOTHING_TITLE' | translate"
              [items]="[
                'PREPARATION_MACHINE_ERROR_NOTHING_ON' | translate,
                'PREPARATION_MACHINE_ERROR_NOTHING_NEAR' | translate,
                'PREPARATION_MACHINE_ERROR_NOTHING_OTHER_APP' | translate,
              ]"
              [action]="'PREPARATION_MACHINE_SEARCH_AGAIN' | translate"
              (act)="startSearch()"
            />
          } @else if (searching()) {
            <!-- The same element once the first machine is there. -->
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
export class MachineNearbyComponent implements OnInit {
  private readonly link = inject(MachineLink);
  protected readonly access = inject(SearchAccess);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The name of the kind of machine. */
  public readonly machineName = input.required<string>();
  public readonly state = input.required<BluetoothMachineState>();
  /** The name of the machine that the state is about. */
  public readonly name = input('');
  /** Connect this one. */
  public readonly picked = output<FoundMachine>();
  public readonly cancelled = output();
  public readonly retried = output();
  /** What had the focus is gone; the title of the page takes it. */
  public readonly focusLost = output();

  protected readonly largeText = largeTextOfApp();
  /** Its hyphens are no places to break it. */
  protected readonly wholeName = computed(() =>
    this.name().replaceAll('-', '\u2011'),
  );
  protected readonly longest = BLUETOOTH_CONNECT_MS / 1000;
  protected readonly found = signal<readonly FoundMachine[]>([]);
  protected readonly searching = signal(false);
  /** Why the search cannot run. */
  protected readonly blocked = signal<SearchBlocked | undefined>(undefined);
  protected readonly nothingFound = signal(false);
  private last?: FoundMachine;
  private search?: Subscription;
  /** Counts the searches, so one asked before a close or a newer search does not start. */
  private searchRun = 0;
  private isInterrupted = false;

  private readonly listShown = computed(
    () => !['connecting', 'failed', 'silent'].includes(this.state()),
  );
  protected readonly problemShown = computed(() =>
    this.listShown()
      ? !!this.blocked() || this.nothingFound()
      : this.state() !== 'connecting',
  );
  /** Only the search or a reason stands by itself below the heading. */
  protected readonly rowsShown = computed(
    () =>
      !this.problemShown() && (!this.listShown() || this.found().length > 0),
  );
  protected readonly aside = computed(() => {
    if (this.state() === 'connecting') {
      return 'MACHINE_CONNECT.READS_ONLY';
    }
    if (this.problemShown()) {
      return '';
    }
    if (this.found().length > 1) {
      return 'MACHINE_CONNECT.SEVERAL_HINT';
    }
    return this.found().length === 0 && this.searching()
      ? 'MACHINE_CONNECT.SEARCH_HINT'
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

  protected pick(machine: FoundMachine): void {
    this.stopSearch();
    this.last = machine;
    this.link.justFound(machine);
    this.picked.emit(machine);
    this.focus('.cancel');
  }

  /** Back to the machines found. */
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
    this.search = this.link
      .searchMachines()
      .pipe(
        // Another search took over the scan: this one goes on after it.
        retry({ delay: SEARCH_ON_MS }),
        takeUntil(timer(SEARCH_MS)),
      )
      .subscribe({
        next: (machine) => this.add(machine),
        complete: () => this.endSearch(),
      });
  }

  private add(machine: FoundMachine): void {
    // A search that goes on finds it again.
    if (this.found().some(({ id }) => id === machine.id)) {
      return;
    }
    this.found.update((found) => [...found, machine]);
    const count = this.found().length;
    const language = this.translate.getCurrentLang() ?? 'en';
    this.announcer.announce(
      this.text(pluralKey('PREPARATION_MACHINE_FOUND', count, language), {
        count: String(count),
      }),
    );
  }

  /** What the reason offers: the settings, or a search that asks before. */
  protected act(blocked: SearchBlocked): void {
    if (blocked.action === 'settings') {
      void this.access.openSettings();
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
    this.search?.unsubscribe();
    this.search = undefined;
    this.searching.set(false);
  }

  private focus(target: string): void {
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector(target),
    );
  }
}
