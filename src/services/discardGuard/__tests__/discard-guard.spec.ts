import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { AskedQuestions } from '../../../test-utils/asked-questions';
import { UIAlert } from '../../uiAlert';
import {
  DiscardGuard,
  injectDiscardGuard,
  LeaveAnswer,
} from '../discard-guard';

describe('DiscardGuard', () => {
  let answer: (choice: 'YES' | 'NO') => void;
  let showConfirm: jasmine.Spy;
  let subscribeWithPriority: jasmine.Spy;
  let unsubscribe: jasmine.Spy;
  let dismissTop: jasmine.Spy;
  let close: jasmine.Spy;
  let discarded: jasmine.Spy;
  let changed: boolean;
  let saving: boolean;
  let modal: HTMLIonModalElement;
  let guard: DiscardGuard;

  beforeEach(() => {
    answer = undefined;
    showConfirm = jasmine.createSpy('showConfirm').and.callFake(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    unsubscribe = jasmine.createSpy('unsubscribe');
    subscribeWithPriority = jasmine
      .createSpy('subscribeWithPriority')
      .and.returnValue({ unsubscribe });
    dismissTop = jasmine.createSpy('dismiss').and.resolveTo(true);
    close = jasmine.createSpy('close').and.resolveTo();
    discarded = jasmine.createSpy('discarded');
    changed = true;
    saving = false;
    modal = document.createElement('div') as unknown as HTMLIonModalElement;
    guard = new DiscardGuard(
      { showConfirm } as unknown as UIAlert,
      { backButton: { subscribeWithPriority } } as unknown as Platform,
      {
        getTop: () => Promise.resolve({ dismiss: dismissTop }),
      } as unknown as AlertController,
      {
        question: 'QUESTION',
        changed: () => changed,
        close,
        discarded,
        saving: () => saving,
      },
      modal,
    );
  });

  // A question left open would keep its Escape listener on the document and
  // answer for the next test.
  afterEach(async () => {
    answer?.('NO');
    await new Promise((resolve) => setTimeout(resolve));
  });

  const canDismiss = (role?: string) =>
    (modal.canDismiss as (data: unknown, role?: string) => Promise<boolean>)(
      undefined,
      role,
    );

  it('closes a form without input without asking', async () => {
    changed = false;

    await guard.confirmDismiss();

    expect(showConfirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('asks before a form with input closes and closes on yes', async () => {
    const closing = guard.confirmDismiss();
    await Promise.resolve();

    expect(showConfirm).toHaveBeenCalledOnceWith(
      'QUESTION',
      'SURE_QUESTION',
      true,
    );
    expect(close).not.toHaveBeenCalled();
    answer('YES');
    await closing;
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps the form on no and asks again next time', async () => {
    const first = guard.confirmDismiss();
    await Promise.resolve();
    answer('NO');
    await first;
    expect(close).not.toHaveBeenCalled();

    const second = guard.confirmDismiss();
    await Promise.resolve();
    expect(showConfirm).toHaveBeenCalledTimes(2);
    answer('YES');
    await second;
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('asks only once when back is pressed twice', async () => {
    const first = guard.confirmDismiss();
    await guard.confirmDismiss();
    await Promise.resolve();

    expect(showConfirm).toHaveBeenCalledTimes(1);
    answer('YES');
    await first;
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('closes only once when an untouched form is left twice', async () => {
    changed = false;

    await Promise.all([guard.confirmDismiss(), guard.confirmDismiss()]);

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('can be left again when closing failed', async () => {
    changed = false;
    close.and.rejectWith(new Error('closing failed'));

    await expectAsync(guard.confirmDismiss()).toBeRejected();
    close.and.resolveTo();
    await guard.confirmDismiss();

    expect(close).toHaveBeenCalledTimes(2);
  });

  it('answers the question with no on back and on Escape', async () => {
    const closing = guard.confirmDismiss();
    await Promise.resolve();

    const [priority, onBack] = subscribeWithPriority.calls.mostRecent().args;
    expect(priority).toBeGreaterThan(100);
    onBack();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await Promise.resolve();
    expect(dismissTop).toHaveBeenCalledTimes(2);
    expect(dismissTop).toHaveBeenCalledWith(undefined, 'cancel');

    answer('NO');
    await closing;
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await Promise.resolve();
    expect(dismissTop).toHaveBeenCalledTimes(2);
  });

  it('turns back and Escape on the modal into the question', async () => {
    expect(await canDismiss('backdrop')).toBeFalse();
    await Promise.resolve();
    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(await canDismiss('gesture')).toBeFalse();
    await Promise.resolve();
    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('takes the question away when the form closes itself meanwhile', async () => {
    const closing = guard.confirmDismiss();
    await Promise.resolve();

    modal.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
    await Promise.resolve();
    expect(dismissTop).toHaveBeenCalledOnceWith(undefined, 'cancel');

    answer('YES');
    await closing;
    expect(close).not.toHaveBeenCalled();
  });

  for (const role of [undefined, 'saved', 'parent-dismissed', 'cancel']) {
    it(`lets the modal close with the role ${role} without asking`, async () => {
      expect(await canDismiss(role)).toBeTrue();
      expect(showConfirm).not.toHaveBeenCalled();
    });
  }

  it('works without a modal', async () => {
    changed = false;
    const alone = new DiscardGuard(
      { showConfirm } as unknown as UIAlert,
      { backButton: { subscribeWithPriority } } as unknown as Platform,
      {} as AlertController,
      { question: 'QUESTION', changed: () => changed, close },
      null,
    );

    await alone.confirmDismiss();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('lets a form be left at once without input, else on yes, without closing it', async () => {
    changed = false;
    expect(await guard.confirmLeave()).toBeTrue();
    expect(showConfirm).not.toHaveBeenCalled();

    changed = true;
    const leaving = guard.confirmLeave();
    // A second choice while asking is not asked about again.
    expect(await guard.confirmLeave()).toBeFalse();
    await Promise.resolve();
    answer('NO');
    expect(await leaving).toBeFalse();

    const again = guard.confirmLeave();
    await Promise.resolve();
    answer('YES');
    expect(await again).toBeTrue();
    expect(showConfirm).toHaveBeenCalledTimes(2);
    expect(close).not.toHaveBeenCalled();
  });

  it('gives up the input only when the form is left without saving', async () => {
    const no = guard.confirmDismiss();
    await Promise.resolve();
    answer('NO');
    await no;
    expect(discarded).not.toHaveBeenCalled();

    const yes = guard.confirmDismiss();
    await Promise.resolve();
    answer('YES');
    await yes;
    expect(discarded).toHaveBeenCalledBefore(close);
  });

  // A tab left by "discard" keeps its page and the form in it, which can
  // still be saved; whoever replaces the form gives up its input.
  it('gives up nothing when the form may only be left', async () => {
    const yes = guard.confirmLeave();
    await Promise.resolve();
    answer('YES');
    expect(await yes).toBeTrue();
    expect(discarded).not.toHaveBeenCalled();
  });

  it('gives up nothing when the form closes itself while asking', async () => {
    const closing = guard.confirmDismiss();
    await Promise.resolve();
    modal.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
    answer('YES');
    await closing;

    expect(discarded).not.toHaveBeenCalled();
  });

  // A brew saves itself after a countdown, which runs on behind the question.
  it('gives up nothing when saving began while it asked, and asks again once that failed', async () => {
    const closing = guard.confirmDismiss();
    await Promise.resolve();
    saving = true;
    answer('YES');
    await closing;

    expect(discarded).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();

    saving = false;
    const again = guard.confirmDismiss();
    await Promise.resolve();
    answer('YES');
    await again;
    expect(discarded).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  describe('with a question of the form itself', () => {
    let say: (choice: LeaveAnswer) => void;
    let question: jasmine.Spy<(end: AbortSignal) => Promise<LeaveAnswer>>;
    let kept: jasmine.Spy;
    let own: DiscardGuard;

    beforeEach(() => {
      question = jasmine.createSpy('question').and.callFake(
        () =>
          new Promise((resolve) => {
            say = resolve;
          }),
      );
      kept = jasmine.createSpy('kept');
      own = new DiscardGuard(
        { showConfirm } as unknown as UIAlert,
        { backButton: { subscribeWithPriority } } as unknown as Platform,
        {} as AlertController,
        {
          question,
          changed: () => changed,
          close,
          discarded,
          kept,
          saving: () => saving,
        },
        modal,
      );
    });

    const done = () => ({
      kept: kept.calls.count(),
      discarded: discarded.calls.count(),
      closed: close.calls.count(),
    });

    for (const { answer: given, isLeft, does } of [
      {
        answer: 'stay',
        isLeft: false,
        does: { kept: 0, discarded: 0, closed: 0 },
      },
      {
        answer: 'keep',
        isLeft: true,
        does: { kept: 1, discarded: 0, closed: 1 },
      },
      {
        answer: 'discard',
        isLeft: true,
        does: { kept: 0, discarded: 1, closed: 1 },
      },
    ] as const) {
      it(`does what is answered: ${given}`, async () => {
        const leaving = own.leave();
        expect(done()).toEqual({ kept: 0, discarded: 0, closed: 0 });

        say(given);

        expect(await leaving).toBe(isLeft);
        expect(done()).toEqual(does);
        expect(showConfirm).not.toHaveBeenCalled();
      });
    }

    it('does not ask it without input', async () => {
      changed = false;
      expect(await own.leave()).toBeTrue();
      expect(question).not.toHaveBeenCalled();
      expect(done()).toEqual({ kept: 0, discarded: 1, closed: 1 });
    });

    it('asks it once for back and ✕ together', async () => {
      expect(await canDismiss('backdrop')).toBeFalse();
      expect(await own.leave()).toBeFalse();

      expect(question).toHaveBeenCalledTimes(1);
      say('stay');
    });

    it('keeps nothing where saving began while it asked', async () => {
      const leaving = own.leave();
      saving = true;
      say('keep');

      expect(await leaving).toBeFalse();
      expect(done()).toEqual({ kept: 0, discarded: 0, closed: 0 });
    });

    it('ends it when the form closes itself meanwhile', async () => {
      const leaving = own.leave();
      const [end] = question.calls.mostRecent().args;
      expect(end.aborted).toBeFalse();

      modal.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
      expect(end.aborted).toBeTrue();

      say('keep');
      await leaving;
      expect(done()).toEqual({ kept: 0, discarded: 0, closed: 0 });
    });

    it('lets the form be left beside another entry with either answer', async () => {
      const leaving = own.confirmLeave();
      say('keep');
      expect(await leaving).toBeTrue();

      const staying = own.confirmLeave();
      say('stay');
      expect(await staying).toBeFalse();
      expect(done()).toEqual({ kept: 0, discarded: 0, closed: 0 });
    });
  });

  it('lets a field that is still typed in tell first', async () => {
    changed = false;
    const typing = new DiscardGuard(
      { showConfirm } as unknown as UIAlert,
      { backButton: { subscribeWithPriority } } as unknown as Platform,
      {} as AlertController,
      {
        question: 'QUESTION',
        beforehand: () => (changed = true),
        changed: () => changed,
        close,
      },
      null,
    );

    const leaving = typing.leave();
    await Promise.resolve();

    expect(showConfirm).toHaveBeenCalledTimes(1);
    answer('NO');
    expect(await leaving).toBeFalse();
  });

  describe('of a form', () => {
    let asked: AskedQuestions;

    function guardOf(question?: string): DiscardGuard {
      asked = new AskedQuestions();
      TestBed.configureTestingModule({
        providers: [
          provideTranslateService(),
          { provide: UIAlert, useValue: { showConfirm } },
          {
            provide: Platform,
            useValue: { backButton: { subscribeWithPriority } },
          },
          { provide: AlertController, useValue: {} },
          { provide: ModalController, useValue: asked },
        ],
      });
      return TestBed.runInInjectionContext(() =>
        injectDiscardGuard({ question, changed: () => true, close }),
      );
    }

    it('asks what every form asks where it has no question of its own', async () => {
      const form = guardOf();
      const staying = form.leave();
      await Promise.resolve();

      expect([asked.title, asked.text]).toEqual([
        'FORM_DISCARD_TITLE',
        'FORM_DISCARD_TEXT',
      ]);
      await asked.answer('FORM_DISCARD_KEEP');
      expect(await staying).toBeFalse();

      // ✕, back, Escape and a tap beside it mean the same.
      const again = form.leave();
      await Promise.resolve();
      await asked.close();
      expect(await again).toBeFalse();
      expect(close).not.toHaveBeenCalled();

      const leaving = form.leave();
      await Promise.resolve();
      await asked.answer('FORM_DISCARD_YES');
      expect(await leaving).toBeTrue();
      expect(close).toHaveBeenCalledTimes(1);
      expect(showConfirm).not.toHaveBeenCalled();
    });

    it('asks its own question where it has one', async () => {
      const leaving = guardOf('QUESTION').leave();
      await Promise.resolve();

      expect(showConfirm.calls.mostRecent().args[0]).toBe('QUESTION');
      expect(asked.title).toBeUndefined();
      answer('NO');
      expect(await leaving).toBeFalse();
    });

    it('takes the question away with a form beside a list that goes away', async () => {
      const leaving = guardOf().leave();
      await Promise.resolve();
      expect(asked.title).toBeDefined();

      TestBed.resetTestingModule();

      expect(await leaving).toBeFalse();
      expect(asked.title).toBeUndefined();
      expect(close).not.toHaveBeenCalled();
    });
  });
});
