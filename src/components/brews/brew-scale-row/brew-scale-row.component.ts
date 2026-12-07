import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  differentRoles,
  readSetups,
  roleOfSetup,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { DeviceRowComponent } from '../../ui/device-row/device-row.component';

/** "Scale for espresso" and the like. */
export const SCALE_FOR_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.SCALE_FOR_ALL',
  espresso: 'SCALE_ROLE.SCALE_FOR',
  filter: 'SCALE_ROLE.SCALE_FOR',
};

/** The word of a role inside a sentence. */
export const ROLE_WORD_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.ALL',
  espresso: 'BEAN_ROASTING_TYPE_ESPRESSO',
  filter: 'BEAN_ROASTING_TYPE_FILTER',
};

const STATE_KEYS = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  searching: 'PREPARATION_MACHINE_STATE_CHECKING',
  'not-found': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
} as const;

/**
 * The scale of the brew in the devices of the form, once two scales are set
 * up by brewing style: which scale fits, "searching …" while the app looks
 * for it, and "not found" with "Try again" and "Use {{other}}" (for this
 * brew only). Once the brew started both buttons go; the brew runs without a
 * scale then. Only the end of a search is announced.
 */
@Component({
  selector: 'brew-scale-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DeviceRowComponent, TranslatePipe],
  template: `
    @if (row(); as r) {
      <div
        #group
        class="scale"
        tabindex="-1"
        [attr.role]="r.notFound ? 'group' : null"
        [attr.aria-label]="r.notFound ? r.label : null"
      >
        <app-device-row
          icon="beanconqueror-scale-outline"
          [name]="r.name"
          [role]="r.role"
          [state]="r.state"
          [warn]="r.notFound"
        />
        @if (r.notFound && !started()) {
          <div class="actions">
            <button
              type="button"
              [attr.aria-label]="
                'PREPARATION_MACHINE_ACTION_FOR'
                  | translate
                    : {
                        action:
                          ('BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate),
                        name: r.name,
                      }
              "
              (click)="retry()"
            >
              {{ 'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate }}
            </button>
            @if (r.other) {
              <button
                type="button"
                [attr.aria-label]="
                  'SCALE_ROLE.USE_OTHER_A11Y' | translate: { name: r.other }
                "
                (click)="useOther()"
              >
                {{ 'SCALE_ROLE.USE_OTHER' | translate: { name: r.other } }}
              </button>
            }
          </div>
        }
      </div>
    }
  `,
  styles: `
    .scale:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }

    /* Side by side when they fit, else one below the other in full width. */
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-2);
      padding: 0 var(--bq-card-pad) var(--bq-space-3);
    }

    button {
      flex: 1 1 12em;
      min-height: var(--bq-touch-target);
      padding: var(--bq-space-1) var(--bq-space-3);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-pill);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-body);
      font-weight: 500;
      cursor: pointer;
    }

    button:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: var(--bq-focus-ring-offset);
    }
  `,
})
export class BrewScaleRowComponent {
  /** The brew started: no button to connect or switch in a running shot. */
  public readonly started = input(false);

  private readonly scaleSwitch = inject(ScaleSwitch);
  private readonly deviceState = inject(DeviceState);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly group = viewChild<ElementRef<HTMLElement>>('group');

  private readonly title = (id: string): string =>
    scaleTitle(this.settings(), id);
  private readonly setups = computed(() => readSetups(this.settings()));

  /** How the search for the scale of the brew stands. */
  private readonly state = computed(() => {
    const search = this.deviceState.scaleSearch();
    if (!search || !differentRoles(this.setups())) {
      return undefined;
    }
    const scale = this.deviceState.scale();
    if (scale?.device_id?.toLowerCase() === search.id.toLowerCase()) {
      return { id: search.id, state: 'connected' as const };
    }
    // A scale that dropped reconnects by itself: it is looked for again.
    return {
      id: search.id,
      state:
        search.state === 'connected' ? ('searching' as const) : search.state,
    };
  });

  protected readonly row = computed(() => {
    const current = this.state();
    if (!current) {
      return undefined;
    }
    const setups = this.setups();
    const role = roleOfSetup(setups, current.id) ?? 'all';
    const other =
      setups.find(
        (setup) => setup.id.toLowerCase() !== current.id.toLowerCase(),
      )?.id ?? '';
    const name = this.title(current.id);
    const roleText: string = this.translate.instant(SCALE_FOR_KEYS[role], {
      role: this.translate.instant(ROLE_WORD_KEYS[role]),
    });
    const state: string = this.translate.instant(STATE_KEYS[current.state]);
    return {
      name,
      role: roleText,
      state,
      notFound: current.state === 'not-found',
      // The group of "not found" with its buttons is named by the row.
      label: `${name}, ${roleText}, ${state}`,
      other: other === '' ? '' : this.title(other),
    };
  });

  public constructor() {
    let before: string | undefined;
    effect(() => {
      const current = this.state();
      const row = this.row();
      untracked(() => {
        // Only the end of a search is spoken, not each change of the method.
        if (
          before === 'searching' &&
          current &&
          current.state !== 'searching'
        ) {
          this.announcer.announce(`${row?.name}, ${row?.state}`);
        }
        before = current?.state;
      });
    });
  }

  protected retry(): void {
    this.scaleSwitch.retry();
    this.keepFocus();
  }

  protected useOther(): void {
    this.scaleSwitch.useOther();
    this.keepFocus();
  }

  /** The buttons go while searching; the focus stays on the row, never on the top of the page. */
  private keepFocus(): void {
    this.group()?.nativeElement.focus();
  }
}
