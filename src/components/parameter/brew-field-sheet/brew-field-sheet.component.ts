import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { CARD_GROUP_CHOICE_NAMES } from '../../../interfaces/parameter/iCardLevel';
import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { largeTextOfApp } from '../../ui/cell-grid/large-text';
import { MoveGroupComponent } from '../../ui/move-group/move-group.component';
import { SheetEdgeComponent } from '../../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../ui/sheet/open-sheet';
import { SwitchRowComponent } from '../../ui/switch-row/switch-row.component';
import type { BrewFieldSheetHost } from '../brew-field-list/brew-field-list.component';

/** The sheet of a field closes to go on with its value on the card. */
export const ON_CARD_ROLE = 'on-card';

/**
 * The sheet of a field of the one list: whether it is in the form, and only then whether a
 * new and a repeated brew take it over, by a switch or as the template has it, and from which
 * view on the card shows it, which leads to the sheet of that value; and its place with "Up"
 * and "Down", the way to sort for keyboards and screen readers. It changes the field through
 * the list right away, stays open and follows the field to its new place.
 */
@Component({
  selector: 'app-brew-field-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    NgTemplateOutlet,
    IonContent,
    IonIcon,
    SwitchRowComponent,
    MoveGroupComponent,
  ],
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  templateUrl: './brew-field-sheet.component.html',
  styleUrl: './brew-field-sheet.component.scss',
})
export class BrewFieldSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly list = input.required<BrewFieldSheetHost>();
  public readonly key = input.required<BrewOrderField>();

  protected readonly index = computed(() =>
    this.list()
      .rows()
      .findIndex((row) => row.key === this.key()),
  );
  protected readonly row = computed(() => this.list().rows()[this.index()]);
  protected readonly count = computed(() => this.list().rows().length);
  protected readonly large = largeTextOfApp();
  protected readonly levelNames = CARD_GROUP_CHOICE_NAMES;
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  protected readonly height = signal<number | null>(null);

  public constructor() {
    addIcons({ chevronForwardOutline });
    // Ionic shows its modal after the content is rendered; a focus before
    // would be lost.
    afterNextRender(() => {
      const modal = this.host.closest('ion-modal');
      if (modal) {
        modal.addEventListener('ionModalDidPresent', () => this.focusTitle(), {
          once: true,
        });
      } else {
        this.focusTitle();
      }
    });
  }

  private focusTitle(): void {
    this.host.querySelector('h1').focus();
  }

  protected switchInForm(on: boolean): void {
    this.height.set(
      Math.ceil(this.body().nativeElement.getBoundingClientRect().height),
    );
    void this.list().switchInForm(this.key(), on);
  }

  protected switchTaken(entry: 'fresh' | 'repeated', on: boolean): void {
    void this.list().switchTaken(entry, this.key(), on);
  }

  protected move(move: ReorderMove): void {
    void this.list().move(move);
  }

  protected close(): Promise<void> {
    return closeSheet(this.host);
  }

  protected openCard(): Promise<void> {
    return closeSheet(this.host, undefined, ON_CARD_ROLE);
  }
}
