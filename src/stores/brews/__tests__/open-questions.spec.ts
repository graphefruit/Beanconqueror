import { TestBed } from '@angular/core/testing';

import { drainMicrotasks } from '../../../test-utils/fake-clock';
import { OpenQuestions } from '../open-questions';

describe('OpenQuestions', () => {
  let questions: OpenQuestions;
  let isAnswered: boolean;
  /** One that is asked until the returned function ends it. */
  const ask = () => {
    let end: (error?: Error) => void;
    questions.hold(
      new Promise<void>((resolve, reject) => {
        end = (error) => (error ? reject(error) : resolve());
      }),
    );
    return async (error?: Error) => {
      end(error);
      await drainMicrotasks();
    };
  };
  const wait = async () => {
    void questions.answered().then(() => (isAnswered = true));
    await drainMicrotasks();
  };

  beforeEach(() => {
    isAnswered = false;
    questions = TestBed.inject(OpenQuestions);
  });

  it('keep nobody waiting where there are none', async () => {
    await wait();

    expect(isAnswered).toBeTrue();
  });

  it('are answered once each of them has ended, in any order, also one that failed', async () => {
    const [first, second, third] = [ask(), ask(), ask()];
    await wait();

    await third();
    expect(isAnswered).toBeFalse();
    await first(new Error('no sheet'));
    expect(isAnswered).toBeFalse();
    await second();

    expect(isAnswered).toBeTrue();
  });

  it('keep whoever waits already for those that have come since', async () => {
    const first = ask();
    await wait();
    const second = ask();

    await first();
    expect(isAnswered).toBeFalse();
    await second();

    expect(isAnswered).toBeTrue();
  });
});
