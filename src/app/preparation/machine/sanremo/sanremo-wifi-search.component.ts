import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  probeSanremoHost,
  readSanremoInfo,
  SanremoInfo,
  sanremoSearchCandidates,
  scanSanremoSubnet,
} from '../../../../classes/preparationDevice/sanremo/sanremo-discovery';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { wifiAddress } from '../../../../native/local-network-plugin';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { appText } from '../../../../services/i18n/app-language';
import { LocalNetworkAccess } from '../../../../services/local-network-access.service';
import { pluralKey } from '../../../../stores/core/plural-key';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { MachineAddressComponent } from '../machine-address.component';
import { MachineProblemComponent } from '../machine-problem.component';

interface Found {
  readonly ip: string;
  readonly info: SanremoInfo;
}

type Mode = 'search' | 'nothing' | 'blocked' | 'manual';

/**
 * Step 2 of the wizard for a Sanremo YOU: the Wi-Fi of the phone is searched, the
 * machines found are listed as they answer, and when none answers the
 * address is typed by hand. The wizard's main button calls `act`.
 */
@Component({
  selector: 'app-sanremo-wifi-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MachineAddressComponent, MachineProblemComponent],
  styleUrls: ['./sanremo-rows.scss', './sanremo-wifi-search.component.scss'],
  template: `
    @if (mode() === 'search') {
      @if (searching()) {
        <h2 class="bq-section-title">
          {{ 'SANREMO_MACHINE_SEARCH_WIFI' | translate }}
        </h2>
        <div class="m-card">
          <div class="m-row" role="status">
            <span class="m-texts">
              <span class="m-plain">{{
                'SANREMO_MACHINE_SEARCHING' | translate
              }}</span>
              <span class="m-value">{{ progressText() }}</span>
            </span>
          </div>
        </div>
        <div
          class="progress"
          role="progressbar"
          aria-valuemin="0"
          [attr.aria-valuemax]="total()"
          [attr.aria-valuenow]="done()"
          [attr.aria-label]="progressName()"
        >
          <span [style.width.%]="percent()"></span>
        </div>
      }
      @if (found().length > 0 || !searching()) {
        <h2 class="bq-section-title" id="sanremo-found">
          {{
            (searching()
              ? 'SANREMO_MACHINE_FOUND_SO_FAR'
              : 'SANREMO_MACHINE_FOUND_IN_WIFI'
            ) | translate
          }}
        </h2>
      }
      @if (found().length > 0) {
        <div class="m-card" role="radiogroup" aria-labelledby="sanremo-found">
          @for (row of rows(); track row.ip) {
            <label class="m-row radio">
              <input
                type="radio"
                name="sanremo-found"
                [value]="row.ip"
                [checked]="row.ip === selected()"
                (change)="selected.set(row.ip)"
              />
              <span class="m-texts">
                <span class="m-plain">{{ row.name }}</span>
                <span class="m-value">{{ row.line }}</span>
              </span>
            </label>
          }
        </div>
      }
      <div class="m-btnrow">
        @if (searching()) {
          <button type="button" class="m-outline" (click)="stop()">
            {{ 'SANREMO_MACHINE_STOP_SEARCH' | translate }}
          </button>
        } @else {
          <button type="button" class="m-outline" (click)="start()">
            {{ 'SANREMO_MACHINE_SEARCH_AGAIN' | translate }}
          </button>
        }
        <button type="button" class="m-text" (click)="byHand()">
          {{ 'SANREMO_MACHINE_ENTER_ADDRESS' | translate }}
        </button>
      </div>
      <p class="m-intro">{{ 'SANREMO_MACHINE_SEARCH_HINT' | translate }}</p>
    } @else {
      @if (mode() === 'nothing') {
        <app-machine-problem
          [title]="'SANREMO_MACHINE_NOTHING_TITLE' | translate"
          [text]="'SANREMO_MACHINE_NOTHING_TEXT' | translate"
          [action]="'SANREMO_MACHINE_SEARCH_AGAIN' | translate"
          (act)="start()"
        />
      }
      @if (mode() === 'blocked') {
        <app-machine-problem
          [title]="'LOCAL_NETWORK_REFUSED_TITLE' | translate"
          [text]="'LOCAL_NETWORK_REFUSED_TEXT' | translate"
          [action]="'SCAN_OPEN_SETTINGS' | translate"
          (act)="openSettings()"
        />
      }
      <h2 class="bq-section-title">
        {{ 'SANREMO_MACHINE_BY_HAND' | translate }}
      </h2>
      <app-machine-address
        [preparation]="preparation()"
        [connection]="connection()"
        [address]="address()"
        (taken)="taken.emit($event)"
      />
      @if (mode() === 'manual') {
        <div class="m-btnrow">
          <button type="button" class="m-outline" (click)="start()">
            {{ 'SANREMO_MACHINE_SEARCH_AGAIN' | translate }}
          </button>
        </div>
      }
    }
  `,
})
export class SanremoWifiSearchComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly announcer = inject(Announcer);
  private readonly network = inject(LocalNetworkAccess);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly connection =
    input.required<DeepReadonly<IConnectedPreparationDevice>>();
  /** The address the method had; its network is searched when the phone does not tell its own. */
  public readonly address = input('');
  public readonly taken = output<string>();

  protected readonly mode = signal<Mode>('search');
  protected readonly searching = signal(false);
  protected readonly done = signal(0);
  protected readonly total = signal(0);
  protected readonly found = signal<readonly Found[]>([]);
  protected readonly selected = signal<string | undefined>(undefined);
  private readonly manual = viewChild(MachineAddressComponent);
  private search?: AbortController;

  protected readonly percent = computed(() =>
    this.total() > 0 ? (this.done() * 100) / this.total() : 0,
  );
  protected readonly progressText = computed(() =>
    this.text('SANREMO_MACHINE_SEARCH_PROGRESS', {
      done: this.done(),
      total: this.total(),
    }),
  );
  protected readonly progressName = computed(
    () => `${this.text('SANREMO_MACHINE_SEARCH_WIFI')}, ${this.progressText()}`,
  );
  protected readonly rows = computed(() =>
    this.found().map(({ ip, info }) => ({
      ip,
      name: info.name || this.text('PREPARATION_DEVICE.TYPE.SANREMO_YOU'),
      line: [
        ip,
        info.board &&
          this.text('SANREMO_MACHINE_BOARD', { version: info.board }),
        info.display &&
          this.text('SANREMO_MACHINE_DISPLAY', { version: info.display }),
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  );

  /** The label of the wizard's main button: connect the one chosen, or check the address. */
  public readonly primary = computed(() =>
    this.mode() === 'search'
      ? 'SANREMO_MACHINE_CONNECT'
      : 'PREPARATION_MACHINE_CHECK',
  );
  public readonly busy = computed(() =>
    this.mode() === 'search'
      ? this.selected() === undefined
      : !!this.manual()?.checking(),
  );

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.search?.abort());
  }

  public ngOnInit(): void {
    void this.start();
  }

  /** The wizard's main button. */
  public act(): void {
    const ip = this.selected();
    if (this.mode() !== 'search') {
      void this.manual()?.check();
    } else if (ip) {
      this.search?.abort();
      this.taken.emit(`http://${ip}`);
    }
  }

  protected async start(): Promise<void> {
    this.search?.abort();
    const search = new AbortController();
    this.search = search;
    this.mode.set('search');
    this.found.set([]);
    this.selected.set(undefined);
    this.done.set(0);
    this.searching.set(true);
    const candidates = sanremoSearchCandidates(
      await wifiAddress(),
      this.address(),
    );
    if (search.signal.aborted) {
      return;
    }
    // Any of them tells: all are in the network of the phone.
    const allowed = await this.network.allowed(candidates[0] ?? '', 'always');
    if (search.signal.aborted) {
      return;
    }
    if (!allowed) {
      this.searching.set(false);
      this.mode.set('blocked');
      return;
    }
    this.total.set(candidates.length);
    const pending: Promise<void>[] = [];
    await scanSanremoSubnet(
      candidates,
      async (ip) => {
        const hit = await probeSanremoHost(ip);
        if (hit) {
          pending.push(this.add(ip, search.signal));
        }
        return hit;
      },
      {
        signal: search.signal,
        onProgress: (done) => {
          if (!search.signal.aborted) {
            this.done.set(done);
          }
        },
      },
    );
    await Promise.all(pending);
    if (this.search !== search) {
      return;
    }
    this.searching.set(false);
    if (this.found().length === 0 && !search.signal.aborted) {
      this.mode.set('nothing');
    }
  }

  private async add(ip: string, signal: AbortSignal): Promise<void> {
    const info = await readSanremoInfo(`http://${ip}`);
    if (signal.aborted) {
      return;
    }
    this.found.update((found) =>
      [...found, { ip, info }].sort((a, b) =>
        a.ip.localeCompare(b.ip, undefined, { numeric: true }),
      ),
    );
    this.selected.update((selected) => selected ?? ip);
    this.announcer.announce(
      this.text(
        pluralKey(
          'PREPARATION_MACHINE_FOUND',
          this.found().length,
          this.translate.getCurrentLang() ?? 'en',
        ),
        { count: this.found().length },
      ),
    );
  }

  protected async openSettings(): Promise<void> {
    await this.network.openSettings();
    await this.start();
  }

  protected stop(): void {
    this.search?.abort();
    this.searching.set(false);
  }

  protected byHand(): void {
    this.stop();
    this.mode.set('manual');
  }
}
