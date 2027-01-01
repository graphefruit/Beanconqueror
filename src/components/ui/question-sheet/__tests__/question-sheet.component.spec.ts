import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { buttonsIn, tap } from '../../../../test-utils/tap';
import { Question, QuestionSheetComponent } from '../question-sheet.component';

const UNSAVED: Question<'stay' | 'discard'> = {
  title: 'Noch nicht gespeichert',
  text: 'Die aufgezeichnete Brühung geht sonst verloren.',
  answers: [
    { answer: 'stay', text: 'Zurück zur Brühung' },
    { answer: 'discard', text: 'Verwerfen' },
  ],
};
const KEEP: Question<'keep' | 'discard' | 'stay'> = {
  title: 'Als Entwurf behalten?',
  text: 'Mit „+“ machst du damit weiter.',
  answers: [
    { answer: 'keep', text: 'Behalten', isMain: true },
    { answer: 'discard', text: 'Verwerfen' },
    { answer: 'stay', text: 'Zurück zur Brühung' },
  ],
};

describe('QuestionSheetComponent', () => {
  let fixture: ComponentFixture<QuestionSheetComponent>;
  let dismiss: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;

  async function show(question: Question, end?: AbortSignal): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(QuestionSheetComponent);
    fixture.componentRef.setInput('question', question);
    fixture.componentRef.setInput('end', end);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const modal = document.createElement('ion-modal');
    Object.assign(modal, { dismiss });
    modal.append(element());
    await fixture.whenStable();
  }

  it('says what it is about and has its answers in their order', async () => {
    await show(KEEP);

    expect(element().querySelector('h1')?.textContent).toBe(KEEP.title);
    expect(element().querySelector('p')?.textContent).toBe(KEEP.text);
    expect(
      buttonsIn(element())
        .map(({ name }) => name)
        .slice(1),
    ).toEqual(['Behalten', 'Verwerfen', 'Zurück zur Brühung']);
  });

  it('has them below each other where one is the main one, and marks what loses something', async () => {
    const looks = () =>
      [...element().querySelectorAll<HTMLElement>('app-sheet-keys button')].map(
        ({ className }) => className,
      );
    await show({
      ...KEEP,
      answers: KEEP.answers.map((one) => ({
        ...one,
        isDanger: one.answer === 'discard',
        isQuiet: one.answer === 'stay',
      })),
    });
    expect(looks()).toEqual(['main alone', 'danger alone', 'quiet alone']);

    TestBed.resetTestingModule();
    await show(UNSAVED);
    expect(looks()).toEqual(['', '']);
  });

  it('closes with the answer that is tapped, and without one with ✕', async () => {
    await show(KEEP);

    tap(element(), 'Verwerfen');
    expect(dismiss).toHaveBeenCalledOnceWith('discard', 'answered');

    tap(element(), 'CLOSE');
    expect(dismiss).toHaveBeenCalledWith(undefined, 'cancel');
  });

  it('goes once there is nothing to ask any more', async () => {
    const end = new AbortController();
    await show(UNSAVED, end.signal);
    expect(dismiss).not.toHaveBeenCalled();

    end.abort();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('goes at once where that was so before it came', async () => {
    await show(UNSAVED, AbortSignal.abort());

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('lets a screen reader say what it is about with the answer that has the focus', async () => {
    await show(UNSAVED);

    const [stay, discard] = [
      ...element().querySelectorAll<HTMLElement>('app-sheet-keys button'),
    ];
    const text = element().querySelector('p');
    expect(stay.hasAttribute('data-sr-focus')).toBeTrue();
    expect(stay.getAttribute('aria-describedby')).toBe(text?.id ?? '');
    expect(discard.hasAttribute('data-sr-focus')).toBeFalse();
    expect(discard.hasAttribute('aria-describedby')).toBeFalse();
  });

  describe('as it is opened', () => {
    const askWith = async (
      result: { data?: unknown; role?: string },
      above?: HTMLElement,
    ) => {
      const created: ModalOptions[] = [];
      const modals = {
        create: (options: ModalOptions) => {
          created.push(options);
          const modal = document.createElement('div');
          document.createElement('ion-app').append(modal);
          return Promise.resolve(
            Object.assign(modal, {
              present: () => Promise.resolve(),
              onWillDismiss: () => Promise.resolve(result),
            }),
          );
        },
      } as unknown as ModalController;
      const answer = await QuestionSheetComponent.ask(modals, KEEP, {
        tablet: false,
        above,
      });
      return { answer, created };
    };

    it('is an alert dialog with the name of its title', async () => {
      const { answer, created } = await askWith({
        data: 'keep',
        role: 'answered',
      });

      expect(answer).toBe('keep');
      expect(created[0].htmlAttributes).toEqual({
        'aria-label': KEEP.title,
        role: 'alertdialog',
      });
      expect(created[0].cssClass).toBe('bq-sheet');
    });

    it('leaves the bar of a brew that runs in use', async () => {
      const bar = document.createElement('div');

      const { created } = await askWith({}, bar);

      expect(created[0].cssClass).toContain('bq-sheet--above');
    });

    it('has no answer when it is closed in another way', async () => {
      for (const role of ['cancel', 'backdrop', 'gesture']) {
        const { answer } = await askWith({ role });
        expect(answer).withContext(role).toBeUndefined();
      }
    });
  });
});

/** As wide as a phone, with the tokens and the shared classes of the app. */
@Component({
  imports: [QuestionSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  styles: `
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div
    class="phone"
    style="font-family: Inter"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    <app-question-sheet [question]="question()" />
  </div>`,
})
class PhoneComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(390);
  public readonly question = signal<Question>(UNSAVED);
}

describe('the answers of a question', () => {
  let fixture: ComponentFixture<PhoneComponent>;
  let phone: PhoneComponent;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(PhoneComponent);
    phone = fixture.componentInstance;
    document.body.append(fixture.nativeElement as HTMLElement);
    await document.fonts.load('600 1rem Inter');
    await fixture.whenStable();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    (fixture.nativeElement as HTMLElement).remove();
  });

  /** From the start of the line on, in whole pixels. */
  const places = () => {
    const root = fixture.nativeElement as HTMLElement;
    const page = root.querySelector('.phone').getBoundingClientRect();
    return [...root.querySelectorAll('app-sheet-keys button')].map((button) => {
      const { left, right, top, width, height } =
        button.getBoundingClientRect();
      const from =
        phone.dir() === 'rtl' ? page.right - right : left - page.left;
      return {
        from: Math.round(from),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
      };
    });
  };

  it('stand side by side, as wide as each other', () => {
    const [stay, discard] = places();

    expect([stay.from, stay.width]).toEqual([16, 175]);
    expect([discard.from, discard.width]).toEqual([199, 175]);
    expect(discard.top).toBe(stay.top);
    expect(stay.height).toBeGreaterThanOrEqual(48);
    expect(discard.height).toBe(stay.height);
  });

  it('begin at the other side from right to left', async () => {
    const before = places();
    phone.dir.set('rtl');
    await fixture.whenStable();

    expect(places().map(({ from }) => from)).toEqual(
      before.map(({ from }) => from),
    );
  });

  it('stand below each other with a main one, all over the whole width', async () => {
    phone.question.set(KEEP);
    await fixture.whenStable();

    const [keep, discard, stay] = places();
    for (const { from, width } of [keep, discard, stay]) {
      expect([from, width]).toEqual([16, 358]);
    }
    expect(discard.top).toBe(keep.top + keep.height + 8);
    expect(stay.top).toBe(discard.top + discard.height + 8);
  });

  it('stand below each other where two do not fit', async () => {
    phone.width.set(320);
    document.documentElement.style.fontSize = '200%';
    await fixture.whenStable();

    const [stay, discard] = places();
    expect([stay.from, stay.width]).toEqual([16, 288]);
    expect([discard.from, discard.width]).toEqual([16, 288]);
    expect(discard.top).toBeGreaterThanOrEqual(stay.top + stay.height);
  });

  it('keep clear of the edge below, less where the home bar of the phone does that', () => {
    const root = fixture.nativeElement as HTMLElement;
    const roomBelow = (inset: string) => {
      root.style.setProperty('--bq-sheet-inset', inset);
      const answers = root.querySelector('app-sheet-keys');
      return getComputedStyle(answers).paddingBottom;
    };

    // As in a sheet that ends above the bar of a brew that runs.
    expect(roomBelow('0px')).toBe('24px');
    expect(roomBelow('34px')).toBe('6px');
  });
});
