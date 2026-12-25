import type { ModalController, ModalOptions } from '@ionic/angular';

import type { Question } from '../../../../components/ui/question-sheet/question-sheet.component';

interface Asked {
  readonly question: Question;
  readonly options: ModalOptions;
  readonly close: (answer?: string) => void;
}

/**
 * The questions that a form asks in a sheet, in the place of Ionic's ModalController: each stands
 * until it is answered, closed, or over.
 */
export class AskedQuestions implements Pick<
  ModalController,
  'create' | 'getTop'
> {
  private open: Asked | undefined;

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
      question: Question;
      end?: AbortSignal;
    };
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
    end?.addEventListener('abort', () => this.open?.close());
    const modal = document.createElement('div');
    document.createElement('ion-app').append(modal);
    return Promise.resolve(
      Object.assign(modal, {
        present: () => Promise.resolve(),
        onWillDismiss: () => closed,
      }) as unknown as HTMLIonModalElement,
    );
  }

  /** Until whoever has asked has done what follows from the answer. */
  private heard(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }
}
