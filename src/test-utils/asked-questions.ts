import type { ModalController, ModalOptions } from '@ionic/angular';

import type { Question } from '../components/ui/question-sheet/question-sheet.component';

interface Asked {
  readonly question: Question;
  readonly options: ModalOptions;
  readonly close: (answer?: string) => void;
}

/**
 * The questions that a form asks in a sheet, in the place of Ionic's ModalController: each stands
 * until it is answered, closed, or over. Any other sheet closes at once with what is `chosen`.
 */
export class AskedQuestions implements Pick<
  ModalController,
  'create' | 'getTop'
> {
  private open: Asked | undefined;

  /** The other sheets, as they were opened. */
  public readonly sheets: ModalOptions[] = [];
  /** Undefined where somebody closes them without choosing. */
  public chosen: unknown;
  /** What was asked so far, by the title. */
  public readonly titles: string[] = [];
  /** The answer each question gets at once; undefined where the test gives it itself. */
  public atOnce: string | undefined;

  /** What is asked now. */
  public get title(): string | undefined {
    return this.open?.question.title;
  }

  public get text(): string | undefined {
    return this.open?.question.text;
  }

  public get options(): ModalOptions | undefined {
    return this.open?.options;
  }

  /** The next of the other sheets. The file of one loads with the first tap on its key. */
  public async nextSheet(): Promise<ModalOptions> {
    const before = this.sheets.length;
    for (let i = 0; i < 40 && this.sheets.length === before; i++) {
      await this.heard();
    }
    return this.sheets[before];
  }

  /** By the text of the answer. */
  public answer(text: string): Promise<void> {
    const answers = this.open?.question.answers ?? [];
    const found = answers.find((one) => one.text === text);
    if (!found) {
      const texts = answers.map((one) => one.text).join(', ');
      throw new Error(`There is no answer "${text}", only ${texts}`);
    }
    this.open.close(found.answer);
    return this.heard();
  }

  /** With ✕, back or a tap beside it. */
  public close(): Promise<void> {
    this.open.close();
    return this.heard();
  }

  /** A question goes by itself, so none is told here. */
  public getTop(): Promise<HTMLIonModalElement | undefined> {
    return Promise.resolve(undefined);
  }

  public create(options: ModalOptions): Promise<HTMLIonModalElement> {
    const { question, end } = options.componentProps as {
      question?: Question;
      end?: AbortSignal;
    };
    if (!question) {
      this.sheets.push(options);
      return Promise.resolve(modalThat(Promise.resolve({ data: this.chosen })));
    }
    const closed = new Promise<{ data?: string; role: string }>((resolve) => {
      this.open = {
        question,
        options,
        close: (answer) => {
          this.open = undefined;
          resolve({ data: answer, role: answer ? 'answered' : 'cancel' });
        },
      };
    });
    this.titles.push(question.title);
    if (this.atOnce) {
      this.open.close(this.atOnce);
    }
    end?.addEventListener('abort', () => this.open?.close());
    return Promise.resolve(modalThat(closed));
  }

  /** Until whoever has asked has done what follows from the answer. */
  private heard(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }
}

/** A modal in the app that closes with this. */
function modalThat(closes: Promise<object>): HTMLIonModalElement {
  const modal = document.createElement('div');
  document.createElement('ion-app').append(modal);
  return Object.assign(modal, {
    present: () => Promise.resolve(),
    onWillDismiss: () => closes,
  }) as unknown as HTMLIonModalElement;
}
