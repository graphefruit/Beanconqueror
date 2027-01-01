import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';

import { IonContent, IonFooter, ModalController } from '@ionic/angular';

import { SheetEdgeComponent } from '../sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { SheetKeysComponent } from '../sheet-keys/sheet-keys.component';
import { closeSheet, openSheet } from '../sheet/open-sheet';

export interface QuestionAnswer<T extends string = string> {
  readonly answer: T;
  readonly text: string;
  /** What is best done in most cases; it stands above the others in the colour of the app. */
  readonly isMain?: boolean;
  /** Something is lost with it. */
  readonly isDanger?: boolean;
  /** It only leads back: without a frame. */
  readonly isQuiet?: boolean;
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
 * answers, one below the other where one of them is the main one, else side by side as they fit.
 * ✕, back, Escape and a tap beside it are no answer.
 */
@Component({
  selector: 'app-question-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
  ],
  styleUrl: './question-sheet.component.scss',
  template: `
    <app-sheet-head [title]="question().title" (closed)="close($event)" />
    <ion-content>
      <app-sheet-edge />
      <p class="text" [id]="textId">{{ question().text }}</p>
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-sheet-keys
        #keys
        [keys]="answers()"
        [answers]="textId"
        (pressed)="answer($event)"
      />
    </ion-footer>
  `,
})
export class QuestionSheetComponent {
  public readonly question = input.required<Question>();
  public readonly end = input<AskOptions['end']>();

  protected readonly textId = `question-sheet-${++sheets}`;
  protected readonly answers = computed(() => {
    const { answers } = this.question();
    const isAlone = answers.some(({ isMain }) => isMain);
    return answers.map(({ answer, ...look }) => ({
      ...look,
      press: answer,
      isAlone,
    }));
  });
  private readonly keys = viewChild.required('keys', {
    read: ElementRef<HTMLElement>,
  });

  constructor() {
    effect((onCleanup) => {
      const end = this.end();
      const close = () => void this.close(this.keys().nativeElement);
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
      focus: true,
    });
    return role === ANSWERED ? data : undefined;
  }

  protected answer(answer: string): Promise<void> {
    return closeSheet(this.keys().nativeElement, answer, ANSWERED);
  }

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from, undefined, 'cancel');
  }
}
