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
import { moveInMenu } from '../ui/action-sheet/action-sheet.component';

export interface PopoverAction {
  itemType: 'action';
  role: string;
  translationKey: string;
  subtitleTranslationKey?: string;
  icon: string;
  /** Drawn in the accent, icon and word, as deleting. */
  danger?: boolean;
  lines?: 'full' | 'inset' | 'none';
  visible?: boolean | Signal<boolean>;
}

export function popoverAction(
  config: Omit<PopoverAction, 'itemType'>,
): PopoverAction {
  return { itemType: 'action', ...config };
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
  items: PopoverAction[];
  breakpoints: number[];
  initialBreakpoint: number;
  /**
   * The click on the button that opens the menu. The menu has no visible
   * title and takes the button's name, e.g. "More actions for Alpha Filter", so a
   * screen reader says which entry it belongs to.
   */
  openedBy?: Event;
}

function isVisible(item: PopoverAction): boolean {
  const visible =
    typeof item.visible === 'function' ? item.visible() : item.visible;
  return visible !== false;
}

@Component({
  selector: 'actions-popover',
  template: `
    <!-- Room for the grip only: no banner landmark without content. -->
    <ion-header translucent aria-hidden="true" />
    <ion-content>
      <div class="menu" role="menu" tabindex="-1" (keydown)="move($event)">
        @for (item of actions(); track item.role; let first = $first) {
          <button
            type="button"
            role="menuitem"
            class="entry"
            [class.entry-lines-none]="item.lines === 'none'"
            [class.danger]="item.danger"
            [tabIndex]="first ? 0 : -1"
            (click)="choose(item.role)"
          >
            <ion-icon aria-hidden="true" [name]="item.icon" />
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
      <app-sheet-close-button />
    </ion-content>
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

    .entry:last-child,
    .entry-lines-none {
      border-bottom: 0;
    }

    ion-icon {
      flex-shrink: 0;
      font-size: 1.5em;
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
  `,
  imports: [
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

  public readonly componentId = input.required<string>();
  public readonly items = input.required<PopoverAction[]>();

  protected readonly actions = computed(() => this.items().filter(isVisible));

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
    const popover = await ActionsPopoverComponent.create(
      modalController,
      opts,
      label,
    );
    await popover.present();
    const { role } = await popover.onWillDismiss();
    return opts.items.some((item) => item.role === role) ? role : undefined;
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
  protected readonly move = moveInMenu;

  async choose(role: string): Promise<void> {
    await this.modalController.dismiss(undefined, role, this.componentId());
  }
}
