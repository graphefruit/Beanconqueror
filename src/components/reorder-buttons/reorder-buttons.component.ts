import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowDownOutline, arrowUpOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Announcer } from '../../services/a11y/announcer.service';

/** An entry moves from one position to another, counted from 0. */
export interface ReorderMove {
  from: number;
  to: number;
}

/**
 * Moves an entry of a sortable list one place up or down: the alternative to
 * dragging its handle, which keyboards and screen readers cannot do. The new
 * position is announced, and the focus stays on the button just used, or on
 * the other one where the entry reached the start or the end of the list.
 */
@Component({
  selector: 'app-reorder-buttons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, IonIcon, TranslatePipe],
  template: `
    <ion-button
      class="move-up"
      [class.bq-secondary]="labelled()"
      [fill]="labelled() ? 'outline' : 'clear'"
      [disabled]="isFirst()"
      [attr.aria-label]="'A11Y.MOVE_UP' | translate: { name: name() }"
      (click)="move(-1)"
    >
      @if (labelled()) {
        <ion-icon aria-hidden="true" slot="start" name="arrow-up-outline" />
        {{ 'REORDER_UP' | translate }}
      } @else {
        <ion-icon aria-hidden="true" slot="icon-only" name="arrow-up-outline" />
      }
    </ion-button>
    <ion-button
      class="move-down"
      [class.bq-secondary]="labelled()"
      [fill]="labelled() ? 'outline' : 'clear'"
      [disabled]="isLast()"
      [attr.aria-label]="'A11Y.MOVE_DOWN' | translate: { name: name() }"
      (click)="move(1)"
    >
      @if (labelled()) {
        <ion-icon aria-hidden="true" slot="start" name="arrow-down-outline" />
        {{ 'REORDER_DOWN' | translate }}
      } @else {
        <ion-icon
          aria-hidden="true"
          slot="icon-only"
          name="arrow-down-outline"
        />
      }
    </ion-button>
  `,
  styles: `
    :host {
      display: flex;
    }

    :host(:not(.labelled)) ion-icon {
      font-size: var(--bq-space-6);
      color: var(--bq-text-secondary);
    }

    :host(:not(.labelled)) ion-button {
      margin-inline: 0;
    }

    :host(.labelled) {
      gap: var(--bq-space-2);
      flex-wrap: wrap;
    }

    /* Less room at the sides, so two words stay on one line on a small phone. */
    :host(.labelled) ion-button {
      --padding-start: calc(var(--bq-space-1) * 2.5);
      --padding-end: calc(var(--bq-space-1) * 2.5);
      flex: 1 1 8em;
      min-height: var(--bq-button-height);
      margin: 0;
      font-size: var(--bq-type-group);
    }

    /* The arrow takes the ink of its word, not the faint global icon tone,
       so the button reads as one. */
    :host(.labelled) ion-icon {
      color: inherit;
    }
  `,
  host: { '[class.labelled]': 'labelled()' },
})
export class ReorderButtonsComponent {
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Position of the entry in the list, counted from 0. */
  public readonly index = input.required<number>();
  /** Number of entries in the list. */
  public readonly count = input.required<number>();
  /** Name of the entry, e.g. "Grind size". */
  public readonly name = input.required<string>();
  /**
   * Short names beside the arrows, where the buttons stand alone (the sheet
   * of a field) instead of in the row of the entry.
   */
  public readonly labelled = input(false);
  public readonly moved = output<ReorderMove>();

  protected readonly isFirst = computed(() => this.index() <= 0);
  protected readonly isLast = computed(() => this.index() >= this.count() - 1);

  constructor() {
    addIcons({
      arrowUpOutline,
      arrowDownOutline,
    });
  }

  protected move(step: -1 | 1): void {
    const from = this.index();
    const to = from + step;
    if (to < 0 || to >= this.count()) {
      return;
    }
    this.moved.emit({ from, to });
    this.announcer.announce(
      String(
        this.translate.instant('A11Y.MOVED_TO_POSITION', {
          name: this.name(),
          position: to + 1,
          count: this.count(),
        }),
      ),
    );
    // The list puts the entry, and these buttons with it, at its new place,
    // which takes the focus off the button.
    afterNextRender(
      () => {
        const used = step < 0 ? '.move-up' : '.move-down';
        const other = step < 0 ? '.move-down' : '.move-up';
        const atEnd = step < 0 ? this.isFirst() : this.isLast();
        const button = this.host.querySelector<HTMLElement>(
          atEnd ? other : used,
        );
        (
          button?.shadowRoot?.querySelector<HTMLElement>('button') ?? button
        )?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
