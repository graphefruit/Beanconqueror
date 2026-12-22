import type { StartPage } from '../popover/start-data/start-page';
import { StartAnswer, StartView } from '../stores/settings/start-data-rules';

/**
 * What the user answers on `view`; `first` is true for the first view of
 * that kind since the page opened. Undefined never answers, as a user who
 * closes the app instead.
 */
export type StartAnswers = (
  view: StartView,
  first: boolean,
) => StartAnswer | undefined;

/**
 * A user who imports the backup that holds more once per opening of the
 * page, or keeps the data, and goes on after every result.
 */
export function answering(choice: 'import' | 'keep'): StartAnswers {
  return (view, first) => {
    switch (view.kind) {
      case 'loss':
        return first && choice === 'import' ? 'import' : 'keep';
      case 'done':
      case 'failed':
        return 'next';
      default:
        return undefined;
    }
  };
}

/** StartPage without a page: answers as `answers` says, records each view. */
export class FakeStartPage implements Pick<
  StartPage,
  'show' | 'answer' | 'close'
> {
  public readonly shown: StartView[] = [];
  public closed = 0;
  private seen = new Set<string>();

  public constructor(public answers: StartAnswers = answering('keep')) {}

  /** The views of `kind` shown so far. */
  public views<K extends StartView['kind']>(
    kind: K,
  ): Extract<StartView, { kind: K }>[] {
    return this.shown.filter(
      (view): view is Extract<StartView, { kind: K }> => view.kind === kind,
    );
  }

  public show(view: StartView): Promise<void> {
    this.shown.push(view);
    return Promise.resolve();
  }

  public answer(): Promise<StartAnswer> {
    const view = this.shown[this.shown.length - 1];
    const first = !this.seen.has(view.kind);
    this.seen.add(view.kind);
    const answer = this.answers(view, first);
    return answer === undefined
      ? new Promise<StartAnswer>(() => undefined)
      : Promise.resolve(answer);
  }

  public close(): Promise<void> {
    this.closed++;
    this.seen = new Set();
    return Promise.resolve();
  }
}
