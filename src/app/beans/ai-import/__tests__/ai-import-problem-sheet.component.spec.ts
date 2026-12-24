import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { aiImportProblemView } from '../../../../stores/beans/bean-ai-import-rules';
import { AiImportProblemSheetComponent } from '../ai-import-problem-sheet.component';

/** A modal controller that records what it creates and closes as told. */
function fakeModals(result: { data?: unknown; role?: string }) {
  const created: ModalOptions[] = [];
  const controller = {
    create: (options: ModalOptions) => {
      created.push(options);
      return Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(result),
      });
    },
  } as unknown as ModalController;
  return { controller, created };
}

describe('AiImportProblemSheetComponent', () => {
  let fixture: ComponentFixture<AiImportProblemSheetComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AiImportProblemSheetComponent],
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => fixture?.destroy());

  async function show(
    view: ReturnType<typeof aiImportProblemView>,
    title: string,
    params: Record<string, string> = {},
  ): Promise<HTMLElement> {
    fixture = TestBed.createComponent(AiImportProblemSheetComponent);
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('title', title);
    fixture.componentRef.setInput('params', params);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    await new Promise((done) => requestAnimationFrame(done));
    return fixture.nativeElement as HTMLElement;
  }

  function words(element: HTMLElement, selector: string): string[] {
    return [...element.querySelectorAll(selector)].map((one) =>
      (one.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
  }

  it('says the cause, the sentence and the status, and is no dialog in the dialog', async () => {
    const element = await show(
      aiImportProblemView({ kind: 'key', status: 401 }),
      'API key rejected',
      { provider: 'OpenAI' },
    );

    expect(element.hasAttribute('role')).toBeFalse();
    expect(element.hasAttribute('aria-label')).toBeFalse();
    expect(words(element, 'h1')).toEqual(['API key rejected']);
    expect(words(element, '#ai-import-problem-text')).toEqual([
      'OpenAI does not accept the key.',
    ]);
    // "Check key" leaves the page, so the photos do not stay.
    expect(words(element, 'p.small')).toEqual([
      'Response from the provider: 401',
    ]);
    expect(words(element, 'ion-button')).toEqual(['Check key', 'Close']);
    expect(element.querySelector('ion-button')?.classList).toContain(
      'bq-primary',
    );
    expect(document.activeElement).toBe(element.querySelector('h1'));
  });

  it('says that the photos stay where every way keeps them', async () => {
    const element = await show(
      aiImportProblemView({ kind: 'limit', status: 429 }),
      'Limit reached',
      { provider: 'OpenAI' },
    );

    expect(words(element, 'p.small')).toEqual([
      'Response from the provider: 429',
      'Your photos are kept.',
    ]);
  });

  it('sends to the address and the connection when the website is not readable', async () => {
    const element = await show(
      aiImportProblemView({ kind: 'pageUnreadable' }),
      'Website not readable',
    );

    expect(words(element, '#ai-import-problem-text')).toEqual([
      'Check the address and the internet connection. The page has to show a coffee.',
    ]);
    expect(words(element, 'ion-button')).toEqual([
      'Try again',
      'Fill in by hand',
    ]);
  });

  it('lists the steps to switch Apple Intelligence on, without photos to keep', async () => {
    const element = await show(
      aiImportProblemView({ kind: 'appleOff' }),
      'Apple Intelligence is off',
    );

    expect(words(element, 'ol li')).toEqual([
      'Open Settings',
      'Choose “Apple Intelligence & Siri”',
      'Turn on Apple Intelligence',
      'Wait until the download is finished',
    ]);
    expect(words(element, 'p.small')).toEqual([]);
    expect(words(element, 'ion-button')).toEqual(['Ok']);
  });

  it('closes with the way chosen, or none', async () => {
    const element = await show(
      aiImportProblemView({ kind: 'unreadable' }),
      'Response not readable',
    );
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    element.querySelector('ion-button')?.dispatchEvent(new Event('click'));
    element.querySelector<HTMLElement>('app-sheet-head button')?.click();
    await fixture.whenStable();

    expect(dismiss.calls.allArgs()).toEqual([
      ['retry', 'chosen'],
      [undefined, 'cancel'],
    ]);
  });

  describe('ask', () => {
    it('resolves the way chosen', async () => {
      const modals = fakeModals({ data: 'settings', role: 'chosen' });
      const view = aiImportProblemView({ kind: 'setup' });

      expect(
        await AiImportProblemSheetComponent.ask(
          modals.controller,
          true,
          view,
          'Set up AI import',
        ),
      ).toBe('settings');
      expect(modals.created).toEqual([
        jasmine.objectContaining({
          component: AiImportProblemSheetComponent,
          componentProps: { view, params: {}, title: 'Set up AI import' },
          htmlAttributes: {
            'aria-label': 'Set up AI import',
            role: 'alertdialog',
          },
        }),
      ]);
    });

    it('resolves nothing when the sheet was closed', async () => {
      const modals = fakeModals({ role: 'backdrop' });

      expect(
        await AiImportProblemSheetComponent.ask(
          modals.controller,
          false,
          aiImportProblemView({ kind: 'noText' }),
          'No text found',
        ),
      ).toBeUndefined();
    });
  });
});
