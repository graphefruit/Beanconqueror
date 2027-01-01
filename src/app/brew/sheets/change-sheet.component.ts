import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
  type Signal,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowUndoOutline,
  swapHorizontalOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKeysComponent,
  type SheetKey,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import type { ChangedOf } from '../../../stores/brews/changed-value-rules';
import type { ChangeView } from './change-view';

/** The role that the sheet closes with where the choice is to be taken back. */
export const UNDO_ROLE = 'undo';
/** And where it is to be made. */
export const APPLY_ROLE = 'apply';

type Press = 'undo' | 'close' | 'apply';

/**
 * What another bean, method or grinder changes in a brew, before or after that: old and new of each value, where the new ones come
 * from, and what stays as it was entered, with the other value to be had. It goes on with the
 * brew, so a value that is taken over moves up, and it closes once nothing is left to tell of.
 */
@Component({
  selector: 'app-change-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonIcon,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  templateUrl: './change-sheet.component.html',
  styleUrl: './change-sheet.component.scss',
})
export class ChangeSheetComponent {
  /** As it stands at any moment, so it comes as a signal of its own. */
  public readonly change = input.required<Signal<ChangeView | undefined>>();
  /** Nothing is changed yet: it asks. */
  public readonly asks = input(false);
  /** Takes the other value of something that was entered. */
  public readonly take = input.required<(of: ChangedOf) => void>();

  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly text = appText();

  /** It leaves as it was. */
  protected readonly view = linkedSignal<
    ChangeView | undefined,
    ChangeView | undefined
  >({
    source: () => this.change()(),
    computation: (now, before) => now ?? before?.value,
  });
  private readonly edge = viewChild.required(SheetEdgeComponent);
  private readonly foot = viewChild.required(SheetKeysComponent);
  /** Then the keys of a keyboard have to reach what there is to read. */
  protected readonly scrolls = computed(
    () => !this.edge().isAtStart() || !this.foot().isAtEnd(),
  );
  protected readonly keys = computed<readonly SheetKey<Press>[]>(() =>
    this.asks()
      ? [
          { press: 'close', text: this.text('CANCEL') },
          {
            press: 'apply',
            text: this.text('BREW_CHANGE.APPLY'),
            isMain: true,
          },
        ]
      : [
          {
            press: 'undo',
            text: this.text('TOAST_UNDO_BUTTON'),
            icon: 'arrow-undo-outline',
          },
          { press: 'close', text: this.text('BREW_CHANGE.DONE'), isMain: true },
        ],
  );

  public constructor() {
    addIcons({ arrowUndoOutline, swapHorizontalOutline, warningOutline });
    effect(() => {
      if (!this.change()()) {
        untracked(() => this.close());
      }
    });
  }

  protected press(press: Press): void {
    const roles = { undo: UNDO_ROLE, apply: APPLY_ROLE, close: undefined };
    this.close(roles[press]);
  }

  protected close(role?: string): void {
    void closeSheet(this.host, undefined, role);
  }

  /** The key goes with its row, so the focus goes on to what is left to do. */
  protected takeOver(of: ChangedOf): void {
    this.take()(of);
    this.host
      .querySelector<HTMLElement>('app-sheet-keys button:last-of-type')
      ?.focus();
  }
}
