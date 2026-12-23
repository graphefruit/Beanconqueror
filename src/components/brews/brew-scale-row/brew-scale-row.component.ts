import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';
import { Announcer } from '../../../services/a11y/announcer.service';
import { ScaleSwitch } from '../../../services/scale-switch.service';
import { DeviceState } from '../../../stores/devices/device-state';
import {
  differentRoles,
  readSetups,
  ROLE_NAME_KEYS,
  roleOfSetup,
  scaleSearchNow,
  scaleTitle,
} from '../../../stores/settings/scale-role-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

/** "Scale for espresso" and the like. */
export const SCALE_FOR_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.SCALE_FOR_ALL',
  espresso: 'SCALE_ROLE.SCALE_FOR',
  filter: 'SCALE_ROLE.SCALE_FOR',
};

const STATE_KEYS = {
  connected: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.CONNECTED',
  searching: 'PREPARATION_MACHINE_STATE_CHECKING',
  'not-found': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
  'bluetooth-off': 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
  permission: 'BLUETOOTH_DEVICE_CHOOSER.STATUS.NOT_FOUND',
} as const;

/** What can take focus after the row; Ionic hosts keep their control in a shadow root. */
const FOCUSABLE = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'ion-button',
  'ion-checkbox',
  'ion-toggle',
  'ion-item[button]',
  '[tabindex]',
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(', ');

/** Shown and enabled, so the focus can rest on it. */
function reachable(element: HTMLElement): boolean {
  return (
    !element.matches(':disabled, [disabled], [aria-disabled="true"]') &&
    element.checkVisibility({ visibilityProperty: true })
  );
}

/** Whether the focus now rests on the element or on its inner control. */
function holdsFocus(element: HTMLElement): boolean {
  const active = document.activeElement;
  return (
    !!active &&
    (active === element ||
      element.contains(active) ||
      !!element.shadowRoot?.contains(active))
  );
}

/** Why the scale could not be searched, with what to do. */
const SEARCH_PROBLEM_KEYS = {
  'bluetooth-off': 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.BLUETOOTH_OFF',
  permission: 'BLUETOOTH_DEVICE_CHOOSER.PROBLEM.PERMISSION',
} as const;

/**
 * The scale of the brew in the devices of the form, once two scales are set
 * up by brewing style, as a field only while it needs something: its
 * state above its name ("searching …", "⚠ not found", below the name why
 * when Bluetooth is off or not allowed), and with "not found" the buttons
 * "Try again" and "Use {{other}}" (for this brew only). A connected scale
 * has no row of its own; the end of its search is still announced.
 * Once the brew started both buttons go; the brew runs without a scale then.
 * A screen reader hears the group as "name, scale for filter, state"; only
 * the end of a search is announced.
 */
@Component({
  selector: 'brew-scale-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  template: `
    @if (shown(); as r) {
      <div
        #group
        class="scale"
        tabindex="-1"
        role="group"
        [attr.aria-label]="r.label"
      >
        <p class="field" aria-hidden="true">
          <span class="state" [class.warn]="r.notFound">
            @if (r.notFound) {
              <ion-icon name="warning-outline" />
            }
            {{ r.state }}
          </span>
          <span class="name">{{ r.name }}</span>
          @if (r.hint) {
            <span class="hint">{{ r.hint }}</span>
          }
        </p>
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
                {{
                  'SCALE_ROLE.USE_OTHER_SCALE' | translate: { name: r.other }
                }}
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

    /* A field of the concept: the state small above, the name below. */
    /* In line with the text of the fields around it (16 from the card). */
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--bq-text-gap);
      margin: 0;
      padding: var(--bq-space-2) var(--bq-space-4);
    }

    .state {
      font-size: var(--bq-type-caption);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: break-word;
    }

    /* As in the concept the symbol alone warns; the words stay plain. */
    .state.warn {
      display: inline-flex;
      align-items: center;
      gap: var(--bq-space-1);
      font-weight: 400;
      color: var(--bq-text-primary);

      ion-icon {
        flex: none;
        width: 1em;
        height: 1em;
      }
    }

    .name {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
      overflow-wrap: break-word;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
      overflow-wrap: break-word;
    }

    /* Side by side when they fit, else one below the other in full width; 12 below the name. */
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--bq-space-2);
      padding: var(--bq-space-1) var(--bq-space-4) var(--bq-space-3);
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The connected one as the connection message names it, so it is heard once. */
  private readonly title = (id: string): string =>
    scaleTitle(this.settings(), id, this.deviceState.scale());
  private readonly setups = computed(() => readSetups(this.settings()));

  /** How the search for the scale of the brew stands. */
  private readonly state = computed(() =>
    differentRoles(this.setups())
      ? scaleSearchNow(
          this.deviceState.scaleSearch(),
          this.deviceState.scale()?.device_id ?? '',
        )
      : undefined,
  );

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
      role: this.translate.instant(ROLE_NAME_KEYS[role]),
    });
    const state: string = this.translate.instant(STATE_KEYS[current.state]);
    const problem =
      current.state === 'bluetooth-off' || current.state === 'permission'
        ? SEARCH_PROBLEM_KEYS[current.state]
        : undefined;
    const hint: string = problem
      ? this.translate.instant(problem, { name })
      : '';
    const said = hint === '' ? state : `${state}, ${hint}`;
    return {
      name,
      state,
      hint,
      said,
      notFound: current.state !== 'searching' && current.state !== 'connected',
      connected: current.state === 'connected',
      label: `${name}, ${roleText}, ${said}`,
      other: other === '' ? '' : this.title(other),
    };
  });

  /** The row on show: none for a connected scale. */
  protected readonly shown = computed(() => {
    const row = this.row();
    return row?.connected ? undefined : row;
  });

  public constructor() {
    addIcons({ warningOutline });
    let before: string | undefined;
    effect(() => {
      const current = this.state();
      const row = this.row();
      untracked(() => {
        // The row goes once connected; focus on it moves on to what follows,
        // once rendered: the graph and its buttons come with the scale.
        if (
          current?.state === 'connected' &&
          this.group()?.nativeElement.contains(document.activeElement)
        ) {
          afterNextRender(() => this.handFocusOn(), {
            injector: this.injector,
          });
        }
        // Only the end of a search is spoken, not each change of the method.
        if (
          before === 'searching' &&
          current &&
          current.state !== 'searching'
        ) {
          this.announcer.announce(`${row?.name}, ${row?.said}`);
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

  /**
   * Focus that was within the row goes to the next control after it that can
   * take it; without one, to the block that follows the row,
   * so the focus never falls back to the top of the page.
   */
  private handFocusOn(): void {
    // The focus fell to the page with the row; elsewhere the user moved it on.
    const active = document.activeElement;
    if (active && active !== document.body) {
      return;
    }
    const host = this.host.nativeElement;
    const scope = host.closest('ion-content') ?? document.body;
    const following = (element: Element): boolean =>
      !host.contains(element) &&
      !!(
        host.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING
      );
    for (const element of scope.querySelectorAll<HTMLElement>(FOCUSABLE)) {
      if (following(element) && reachable(element)) {
        // Ionic hosts do not delegate focus: their control in the shadow root takes it.
        element.focus();
        element.shadowRoot?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
        if (holdsFocus(element)) {
          return;
        }
      }
    }
    let block = host.nextElementSibling;
    while (block instanceof HTMLElement && !reachable(block)) {
      block = block.nextElementSibling;
    }
    if (block instanceof HTMLElement) {
      if (!block.hasAttribute('tabindex')) {
        block.tabIndex = -1;
      }
      block.focus();
    }
  }

  /** The buttons go while searching; the focus stays on the row, never on the top of the page. */
  private keepFocus(): void {
    this.group()?.nativeElement.focus();
  }
}
