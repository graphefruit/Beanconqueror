import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  Signal,
} from '@angular/core';

import { IonIcon, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { sheetFrame } from '../sheet/open-sheet';

/** An entry of the sheet; `translationKey` and `icon` as the rules give them. */
export interface SheetAction {
  readonly role: string;
  readonly translationKey: string;
  readonly icon: string;
  /** Written out at the end of the row, e.g. the brews "1.312". */
  readonly count?: string;
  /** Deleting: word and icon in the accent. */
  readonly danger?: boolean;
}

/** Entries that belong together; a hairline stands between groups. */
export interface SheetGroup {
  /** Translation key of a state shown above the entries, e.g. of a machine. */
  readonly status?: string;
  readonly actions: readonly SheetAction[];
}

/** An entry as the action rules of an object give it. */
export interface RuleAction {
  readonly role: string;
  readonly translationKey: string;
  readonly icon: string;
  readonly count?: number;
  readonly danger?: boolean;
}

/** The groups of the rules of an object with their counts written out. */
export function sheetGroupsOf(
  groups: readonly (readonly RuleAction[])[],
  numberText: (count: number) => string,
): SheetGroup[] {
  return groups
    .filter((group) => group.length > 0)
    .map((group) => ({
      actions: group.map(({ count, ...entry }) =>
        count === undefined ? entry : { ...entry, count: numberText(count) },
      ),
    }));
}

/** What the sheet of an object needs to open. */
export interface ActionSheetOptions {
  readonly id: string;
  /** The name of the object: the title and the name of the dialog. */
  readonly title: string;
  /** The title as said, where it is said other than it is shown. */
  readonly titleSaid?: string;
  /** A line below the title, its parts apart at large text: "238 g · 312 brews". */
  readonly subtitle?: readonly string[];
  /** The line as said, which describes the dialog. */
  readonly subtitleSaid?: string;
  readonly groups: Signal<readonly SheetGroup[]>;
  /** A tablet shows the sheet as a dialog in the middle. */
  readonly tablet: boolean;
  /** A level of another sheet: "Back" closes it with `SHEET_BACK`. */
  readonly back?: boolean;
}

/** The role of a sheet closed by "Back". */
export const SHEET_BACK = 'back';

const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (Math.max(index, 0) - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/**
 * Arrow keys, Home and End move between the entries of the menu the key
 * was pressed in (menu pattern).
 */
export function moveInMenu(event: KeyboardEvent): void {
  const next = MOVES[event.key];
  const menu = event.currentTarget as HTMLElement;
  const entries = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  if (!next || entries.length === 0) {
    return;
  }
  event.preventDefault();
  const index = entries.indexOf(document.activeElement as HTMLElement);
  entries[next(index, entries.length)].focus();
}

/**
 * The sheet "More actions" of an object: from below over the full
 * width, a dialog in the middle on a tablet. Its head names the object and
 * closes it; the entries follow in their groups, deleting last. "…" and a
 * long press on a card open the same sheet. It closes with the role of the
 * entry chosen; the caller carries it out.
 */
@Component({
  selector: 'app-action-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon, SheetEdgeComponent, SheetHeadComponent],
  styleUrl: './action-sheet.component.scss',
  template: `
    <app-sheet-head
      [title]="title()"
      [titleSaid]="titleSaid()"
      [backName]="back() ? ('BACK' | translate) : undefined"
      (closed)="close($event, 'cancel')"
      (back)="close($event, backRole)"
    >
      @if (subtitle().length > 0) {
        <p class="subtitle">
          <span aria-hidden="true">
            @for (part of subtitle(); track $index; let last = $last) {
              <span class="part">{{ part }}</span>
              @if (!last) {
                <span class="dot"> · </span>
              }
            }
          </span>
          <span class="visually-hidden">{{ subtitleSaid() }}</span>
        </p>
      }
    </app-sheet-head>
    <!-- A menu holds its entries only: the state of a group stands before
         it, and the group points to it. -->
    @for (group of shown(); track $index) {
      @if (group.status) {
        <p class="status" role="status" [id]="'action-sheet-status-' + $index">
          {{ group.status | translate }}
        </p>
      }
    }
    <div
      class="menu"
      role="menu"
      tabindex="-1"
      [attr.aria-label]="titleSaid() || title()"
      (keydown)="move($event)"
    >
      <app-sheet-edge />
      @for (
        group of shown();
        track $index;
        let firstGroup = $first, index = $index
      ) {
        <div
          role="group"
          class="group"
          [attr.aria-describedby]="
            group.status ? 'action-sheet-status-' + index : null
          "
        >
          @for (entry of group.actions; track entry.role; let first = $first) {
            <button
              type="button"
              role="menuitem"
              class="entry"
              [class.danger]="entry.danger"
              [tabIndex]="firstGroup && first ? 0 : -1"
              [attr.aria-label]="
                entry.count
                  ? (entry.translationKey | translate) + ', ' + entry.count
                  : null
              "
              (click)="close($event.currentTarget, entry.role)"
            >
              <ion-icon [name]="entry.icon" aria-hidden="true" />
              <span class="label">{{ entry.translationKey | translate }}</span>
              @if (entry.count) {
                <span class="count">{{ entry.count }}</span>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class ActionSheetComponent {
  public readonly title = input.required<string>();
  public readonly titleSaid = input('');
  public readonly subtitle = input<readonly string[]>([]);
  public readonly subtitleSaid = input('');
  /** A signal, so a state that arrives while the sheet is open shows. */
  public readonly groups = input.required<Signal<readonly SheetGroup[]>>();
  public readonly back = input(false);

  protected readonly backRole = SHEET_BACK;

  protected readonly shown = computed(() => this.groups()());
  protected readonly move = moveInMenu;

  /**
   * Opens the sheet and resolves the role of the entry chosen; undefined
   * when it was closed without one. The focus is on the title once it is
   * shown and goes back to where it was when it closes (Ionic).
   */
  public static async pick(
    modalController: ModalController,
    options: ActionSheetOptions,
  ): Promise<string | undefined> {
    const described = (options.subtitle?.length ?? 0) > 0;
    const modal = await modalController.create({
      component: ActionSheetComponent,
      componentProps: {
        title: options.title,
        ...(options.titleSaid ? { titleSaid: options.titleSaid } : {}),
        groups: options.groups,
        ...(options.back ? { back: true } : {}),
        ...(described
          ? { subtitle: options.subtitle, subtitleSaid: options.subtitleSaid }
          : {}),
      },
      id: options.id,
      cssClass: ['bq-sheet', 'bq-action-sheet'],
      htmlAttributes: { 'aria-label': options.titleSaid ?? options.title },
      ...sheetFrame(options.tablet),
    });
    await modal.present();
    // The dialog role sits inside the shadow root of the modal, which no id
    // of the line reaches; so the dialog carries the line as said.
    if (described && options.subtitleSaid) {
      modal.shadowRoot
        ?.querySelector('[role="dialog"]')
        ?.setAttribute('aria-description', options.subtitleSaid);
    }
    modal.querySelector<HTMLElement>('h1')?.focus();
    const { role } = await modal.onWillDismiss();
    const roles = [
      ...options
        .groups()
        .flatMap((group) => group.actions.map((entry) => entry.role)),
      ...(options.back ? [SHEET_BACK] : []),
    ];
    return role !== undefined && roles.includes(role) ? role : undefined;
  }

  protected async close(from: EventTarget | null, role: string): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(undefined, role);
  }
}
