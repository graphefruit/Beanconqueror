import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  Signal,
} from '@angular/core';

import {
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
  PopoverController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  analyticsOutline,
  archiveOutline,
  cafeOutline,
  cameraOutline,
  copyOutline,
  download,
  flameOutline,
  heart,
  heartOutline,
  imagesOutline,
  listOutline,
  pencilOutline,
  powerOutline,
  qrCodeOutline,
  reorderThreeOutline,
  shareSocialOutline,
  snowOutline,
  thermometerOutline,
  trashOutline,
  trophy,
  trophyOutline,
  wifiOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetCloseButtonComponent } from '../sheet-close-button/sheet-close-button.component';

export interface PopoverAction {
  itemType: 'action';
  role: string;
  translationKey: string;
  subtitleTranslationKey?: string;
  icon: string;
  iconColor?: string;
  /** Drawn in the accent, icon and word, as deleting. */
  danger?: boolean;
  lines?: 'full' | 'inset' | 'none';
  visible?: boolean | Signal<boolean>;
}

export interface PopoverHeader {
  itemType: 'header';
  translationKey: string;
  visible?: boolean | Signal<boolean>;
}

export interface PopoverDivider {
  itemType: 'divider';
  visible?: boolean | Signal<boolean>;
}

/** A line that tells a state and cannot be chosen; a screen reader reads out each change of its text. */
export interface PopoverStatus {
  itemType: 'status';
  translationKey: Signal<string>;
  visible?: boolean | Signal<boolean>;
}

export type PopoverItem =
  PopoverAction | PopoverHeader | PopoverDivider | PopoverStatus;

export function popoverAction(
  config: Omit<PopoverAction, 'itemType'>,
): PopoverAction {
  return { itemType: 'action', ...config };
}

export function popoverHeader(
  config: Omit<PopoverHeader, 'itemType'>,
): PopoverHeader {
  return { itemType: 'header', ...config };
}

export function popoverStatus(
  config: Omit<PopoverStatus, 'itemType'>,
): PopoverStatus {
  return { itemType: 'status', ...config };
}

export function popoverDivider(
  config: Omit<PopoverDivider, 'itemType'> = {},
): PopoverDivider {
  return { itemType: 'divider', ...config };
}

/**
 * The name of a button. Ionic moves it from ion-button to the button in its
 * shadow root and leaves an empty aria-label on the host.
 */
function buttonName(button: Element): string | null {
  return (
    button.getAttribute('aria-label') ||
    button.shadowRoot
      ?.querySelector('[aria-label]')
      ?.getAttribute('aria-label') ||
    null
  );
}

interface ActionsPopoverOptions {
  id: string;
  items: PopoverItem[];
  breakpoints: number[];
  initialBreakpoint: number;
  /**
   * The click on the button that opens the menu. The menu has no visible
   * title and takes the button's name, e.g. "More actions for Alpha Filter", so a
   * screen reader says which entry it belongs to.
   */
  openedBy?: Event;
  /**
   * Shows the menu below this element, flush with its end, instead of as a
   * sheet from below (V4 12.3): a card (`card`, its inner edge) or a button.
   */
  anchor?: {
    element: Element;
    popovers: PopoverController;
    card?: boolean;
  };
}

/** From this root text size on (150 %), a menu at its anchor is too narrow. */
const LARGE_TEXT_PX = 24;

/** A run of entries under one header, or after a divider. */
export interface PopoverGroup {
  /** Stable across visibility changes: the header or the first entry. */
  id: string;
  header?: PopoverHeader;
  /** A divider stands before the group. */
  divided: boolean;
  /** Stands before the entries and keeps its element while its text changes. */
  status?: PopoverStatus;
  actions: PopoverAction[];
}

/**
 * The visible entries in the groups a menu reads them in. A group starts with
 * its first visible entry, so a header without one is left out.
 */
export function popoverGroups(items: readonly PopoverItem[]): PopoverGroup[] {
  const groups: PopoverGroup[] = [];
  let open: PopoverGroup | undefined;
  let header: PopoverHeader | undefined;
  let divided = false;
  for (const item of items.filter(isVisible)) {
    if (item.itemType === 'action' || item.itemType === 'status') {
      if (!open) {
        const own =
          item.itemType === 'action' ? `action:${item.role}` : 'status';
        const id = header ? `header:${header.translationKey}` : own;
        open = { id, header, divided, actions: [] };
        groups.push(open);
        divided = false;
      }
      if (item.itemType === 'action') {
        open.actions.push(item);
      } else {
        open.status = item;
      }
      continue;
    }
    open = undefined;
    header = item.itemType === 'header' ? item : undefined;
    if (item.itemType === 'divider') {
      divided = groups.length > 0;
    }
  }
  return groups;
}

function isVisible(item: PopoverItem): boolean {
  const visible =
    typeof item.visible === 'function' ? item.visible() : item.visible;
  return visible !== false;
}

function rootTextPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize);
}

const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (Math.max(index, 0) - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

@Component({
  selector: 'actions-popover',
  template: `
    @if (anchored()) {
      <ng-container [ngTemplateOutlet]="menu" />
    } @else {
      <!-- Room for the grip only: no banner landmark without content. -->
      <ion-header translucent aria-hidden="true" />
      <ion-content>
        <ng-container [ngTemplateOutlet]="menu" />
        <app-sheet-close-button />
      </ion-content>
    }
    <ng-template #menu>
      <div class="menu" role="menu" tabindex="-1" (keydown)="move($event)">
        @for (group of groups(); track group.id; let firstGroup = $first) {
          @if (group.divided) {
            <hr />
          }
          <div
            role="group"
            [attr.aria-labelledby]="
              group.header ? componentId() + '-' + group.id : null
            "
          >
            @if (group.header) {
              <h4 [id]="componentId() + '-' + group.id" aria-hidden="true">
                {{ group.header.translationKey | translate }}
              </h4>
            }
            @if (group.status; as status) {
              <p class="status" role="status">
                {{ status.translationKey() | translate }}
              </p>
            }
            @for (item of group.actions; track item.role; let first = $first) {
              <button
                type="button"
                role="menuitem"
                class="entry"
                [class.entry-lines-none]="item.lines === 'none'"
                [class.danger]="item.danger"
                [tabIndex]="firstGroup && first ? 0 : -1"
                (click)="choose(item.role)"
              >
                <ion-icon
                  aria-hidden="true"
                  [name]="item.icon"
                  [style.color]="item.iconColor"
                />
                <span class="entry-text">
                  {{ item.translationKey | translate }}
                  @if (item.subtitleTranslationKey) {
                    <span class="entry-subtitle">{{
                      item.subtitleTranslationKey | translate
                    }}</span>
                  }
                </span>
              </button>
            }
          </div>
        }
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      ion-header {
        height: 40px;
        background-color: var(--ion-color-light);
      }
    }

    /*
     * The rows of an Ionic list in md mode, as the menu showed before, in
     * tokens: sizes follow the text size, colours follow the mode.
     */
    .menu {
      padding-block: var(--bq-space-2);
    }

    h4 {
      margin-inline: var(--bq-space-8);
    }

    .entry {
      display: flex;
      align-items: center;
      gap: var(--bq-space-8);
      box-sizing: border-box;
      width: calc(100% - 2 * var(--bq-space-4));
      min-height: var(--bq-space-12);
      margin-inline: var(--bq-space-4);
      padding: 0.625rem var(--bq-space-4);
      border: 0;
      border-bottom: 1px solid var(--ion-item-border-color);
      background: transparent;
      color: var(--bq-text-primary);
      font: inherit;
      font-size: var(--bq-type-body);
      text-align: start;
    }

    .entry:active {
      background: var(--bq-surface-mid);
    }

    .menu > div:last-child .entry:last-child,
    .entry-lines-none {
      border-bottom: 0;
    }

    ion-icon {
      flex-shrink: 0;
      font-size: 1.5em;
      color: var(--bq-text-secondary);
    }

    .status {
      margin: 0;
      padding: 0.625rem var(--bq-space-8);
      color: var(--bq-text-secondary);
    }

    .entry-subtitle {
      display: block;
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    .danger,
    .danger ion-icon {
      color: var(--bq-text-accent);
    }

    /*
     * At its anchor (V4 12.3): the name 14/600 on top, rows of 48 with the
     * icon 24 and 12 to the word, groups 4 inside between hairlines. Styled
     * by the class of its popover, which is there when Ionic measures it.
     */
    :host-context(ion-popover.bq-menu) {
      /* Within the box Ionic gives it; the menu scrolls where it ends at the
         bottom edge of the screen. */
      display: flex;
      flex-direction: column;
      min-height: 0;
      max-height: 100%;

      .menu {
        box-sizing: border-box;
        flex: 0 1 auto;
        min-height: 0;
        overflow-y: auto;
        padding-block: var(--bq-space-1);
        border: 1px solid var(--bq-border-strong);
        border-radius: var(--bq-radius-overlay);
        background: var(--bq-surface-sheet);
        box-shadow: var(--bq-shadow-card-open);
        pointer-events: auto;
      }

      h4 {
        margin: calc(-1 * var(--bq-space-1)) 0 0;
        padding: var(--bq-space-2) var(--bq-space-3) var(--bq-space-1);
        font-size: var(--bq-type-caption);
        font-weight: 600;
        line-height: var(--bq-leading-caption);
        color: var(--bq-text-secondary);
      }

      .status {
        padding: 0 var(--bq-space-3) var(--bq-space-2);
        border-block-end: 1px solid var(--bq-border-card);
        font-size: var(--bq-type-caption);
        line-height: var(--bq-leading-caption);
      }

      hr {
        height: 0;
        margin: 0;
        border: 0;
        border-block-start: 1px solid var(--bq-border-card);
        border-radius: 0;
      }

      [role='group'] {
        padding-block: var(--bq-space-1);
      }

      .entry {
        gap: var(--bq-space-3);
        width: 100%;
        margin: 0;
        padding: var(--bq-space-1) var(--bq-space-3);
        border: 0;
        line-height: var(--bq-leading-body);
      }

      ion-icon {
        font-size: var(--bq-space-6);
      }
    }
  `,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonHeader,
    IonContent,
    IonIcon,
    SheetCloseButtonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActionsPopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly popoverController = inject(PopoverController);

  public readonly componentId = input.required<string>();
  public readonly items = input.required<PopoverItem[]>();
  /** Shown at its anchor (a popover), not as a sheet. */
  public readonly anchored = input(false);

  protected readonly groups = computed(() => popoverGroups(this.items()));

  constructor() {
    // Icons referenced by any caller/user must be registered here
    addIcons({
      analyticsOutline,
      archiveOutline,
      cafeOutline,
      cameraOutline,
      copyOutline,
      download,
      flameOutline,
      heart,
      heartOutline,
      imagesOutline,
      listOutline,
      pencilOutline,
      powerOutline,
      qrCodeOutline,
      reorderThreeOutline,
      shareSocialOutline,
      snowOutline,
      thermometerOutline,
      trashOutline,
      trophy,
      trophyOutline,
      wifiOutline,
    });
  }

  /**
   * Shows the menu and resolves the role of the action chosen in it.
   * Undefined when it was closed without one: Ionic then puts its own
   * reason into the role, 'backdrop' for a tap beside the menu.
   */
  static async pick(
    modalController: ModalController,
    opts: ActionsPopoverOptions,
  ): Promise<string | undefined> {
    // Read at once: the event loses its target once it has been handled.
    const opener = opts.openedBy?.currentTarget;
    const label = opener instanceof Element ? buttonName(opener) : null;
    const popover =
      opts.anchor && !ActionsPopoverComponent.asSheet(rootTextPx())
        ? await ActionsPopoverComponent.createAt(opts, opts.anchor, label)
        : await ActionsPopoverComponent.create(modalController, opts, label);
    await popover.present();
    const { role } = await popover.onWillDismiss();
    return opts.items.some(
      (item) => item.itemType === 'action' && item.role === role,
    )
      ? role
      : undefined;
  }

  /** Large text needs the width of the screen: the menu is a sheet then. */
  static asSheet(rootTextPx: number): boolean {
    return rootTextPx >= LARGE_TEXT_PX;
  }

  private static createAt(
    opts: ActionsPopoverOptions,
    anchor: NonNullable<ActionsPopoverOptions['anchor']>,
    label: string | null,
  ): Promise<HTMLIonPopoverElement> {
    return anchor.popovers.create({
      component: ActionsPopoverComponent,
      componentProps: {
        componentId: opts.id,
        items: opts.items,
        anchored: true,
      },
      id: opts.id,
      // Ionic places a popover at the target of the event.
      event: { target: anchor.element } as unknown as Event,
      side: 'bottom',
      alignment: 'end',
      cssClass: anchor.card ? ['bq-menu', 'bq-menu-card'] : ['bq-menu'],
      htmlAttributes: label ? { 'aria-label': label } : undefined,
    });
  }

  private static create(
    modalController: ModalController,
    opts: ActionsPopoverOptions,
    label: string | null,
  ): Promise<HTMLIonModalElement> {
    return modalController.create({
      component: ActionsPopoverComponent,
      componentProps: { componentId: opts.id, items: opts.items },
      id: opts.id,
      htmlAttributes: label ? { 'aria-label': label } : undefined,
      cssClass: 'popover-actions',
      breakpoints: opts.breakpoints,
      initialBreakpoint: opts.initialBreakpoint,
      // Ionic 9 makes the drag handle a keyboard stop that cycles through the
      // sheet sizes. With a single size it could not change anything, so it
      // stays out of the tab order then.
      handleBehavior:
        opts.breakpoints.filter((breakpoint) => breakpoint > 0).length > 1
          ? 'cycle'
          : 'none',
    });
  }

  /** Arrow keys, Home and End move between the entries (menu pattern). */
  protected move(event: KeyboardEvent): void {
    const next = MOVES[event.key];
    const menu = event.currentTarget as HTMLElement;
    const entries = [
      ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    if (!next || entries.length === 0) {
      return;
    }
    event.preventDefault();
    const index = entries.indexOf(document.activeElement as HTMLElement);
    entries[next(index, entries.length)].focus();
  }

  async choose(role: string): Promise<void> {
    const overlays = this.anchored()
      ? this.popoverController
      : this.modalController;
    await overlays.dismiss(undefined, role, this.componentId());
  }
}
