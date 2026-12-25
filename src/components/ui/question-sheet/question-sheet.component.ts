import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

import { IonContent, IonFooter, ModalController } from '@ionic/angular';

import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../sheet/open-sheet';

export interface QuestionAnswer<T extends string = string> {
  readonly answer: T;
  readonly text: string;
  /** What is best done in most cases; it stands above the others in the colour of the app. */
  readonly isMain?: boolean;
}

/** Its texts are translated. */
export interface Question<T extends string = string> {
  readonly title: string;
  readonly text: string;
  /** The first one has the focus, so it has to be one that loses nothing. */
  readonly answers: readonly QuestionAnswer<T>[];
}

export interface AskOptions {
  readonly tablet: boolean;
  /** Aborted once there is nothing to ask any more: then the sheet closes without an answer. */
  readonly end?: AbortSignal;
  /** The bar of a brew that is under way, which stays in use; see openSheet(). */
  readonly above?: HTMLElement;
}

/** The role the sheet closes with when one of its answers was chosen. */
const ANSWERED = 'answered';

let sheets = 0;

/**
 * Asks something in a sheet of the form of a brew: a title, a sentence below it and two or three
 * answers, side by side as they fit. ✕, back, Escape and a tap beside it are no answer.
 */
@Component({
  selector: 'app-question-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [IonContent, IonFooter, SheetHeadComponent],
  styleUrl: './question-sheet.component.scss',
  template: `
    <app-sheet-head [title]="question().title" (closed)="close($event)" />
    <ion-content>
      <p class="text" [id]="textId">{{ question().text }}</p>
    </ion-content>
    <ion-footer class="ion-no-border">
      <div #answers class="answers">
        @for (one of question().answers; track one.answer) {
          <button
            type="button"
            [class.main]="one.isMain"
            [attr.data-sr-focus]="$first ? '' : null"
            [attr.aria-describedby]="$first ? textId : null"
            (click)="close($event.currentTarget, one.answer)"
          >
            {{ one.text }}
          </button>
        }
      </div>
    </ion-footer>
  `,
})
export class QuestionSheetComponent {
  public readonly question = input.required<Question>();
  public readonly end = input<AskOptions['end']>();

  protected readonly textId = `question-sheet-${++sheets}`;
  private readonly answers =
    viewChild.required<ElementRef<HTMLElement>>('answers');

  constructor() {
    effect((onCleanup) => {
      const end = this.end();
      const close = () => void this.close(this.answers().nativeElement);
      if (end?.aborted) {
        close();
      }
      end?.addEventListener('abort', close);
      onCleanup(() => end?.removeEventListener('abort', close));
    });
  }

  /** Opens the sheet, a dialog on a tablet; undefined where it was closed without an answer. */
  public static async ask<T extends string>(
    modalController: ModalController,
    question: Question<T>,
    { tablet, end, above }: AskOptions,
  ): Promise<T | undefined> {
    const { data, role } = await openSheet<T>(modalController, {
      component: QuestionSheetComponent,
      props: { question, end },
      tablet,
      above,
      label: question.title,
      alert: true,
      flat: true,
      focus: true,
    });
    return role === ANSWERED ? data : undefined;
  }

  protected close(from: EventTarget | null, answer?: string): Promise<void> {
    return closeSheet(from, answer, answer ? ANSWERED : 'cancel');
  }
}
