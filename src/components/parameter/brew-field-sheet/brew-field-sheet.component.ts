import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewOrderField } from '../../../stores/brews/brew-field-order-rules';
import { ReorderMove } from '../../reorder-buttons/reorder-buttons.component';
import { MoveGroupComponent } from '../../ui/move-group/move-group.component';
import type { BrewFieldSheetHost } from '../brew-field-list/brew-field-list.component';
import type { BrewParameterSection } from '../custom-parameter-editor';

/**
 * The sheet of a field of the one list: whether it is in the form, and only
 * then whether a new brew takes it over from the last brew and repeats it
 * (the card has a tab of its own); and its place with "Up" and "Down", the way to sort
 * for keyboards and screen readers. It changes the field through the list
 * right away and follows the field to its new place.
 */
@Component({
  selector: 'app-brew-field-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonList,
    IonItem,
    IonToggle,
    MoveGroupComponent,
  ],
  host: { class: 'bq-page' },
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
  public constructor() {
    addIcons({ closeOutline });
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
    this.host.querySelector<HTMLElement>('#brew-field-sheet-title')?.focus();
  }

  protected toggle(section: BrewParameterSection, value: boolean): void {
    void this.list().toggle(this.key(), section, value);
  }

  protected move(move: ReorderMove): void {
    void this.list().move(move);
  }

  protected async close(): Promise<void> {
    await this.host.closest('ion-modal')?.dismiss(undefined, 'cancel');
  }
}
