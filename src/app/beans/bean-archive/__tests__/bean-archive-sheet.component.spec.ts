import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { ArchivedValues } from '../../../../stores/beans/bean-archive-rules';
import { BeanRatingControl } from '../../../../stores/beans/bean-sheet-rules';
import {
  BagPlace,
  BeanArchiveSheetComponent,
} from '../bean-archive-sheet.component';

const STARS: BeanRatingControl = { value: 4, max: 5, step: 1, stars: true };

describe('BeanArchiveSheetComponent', () => {
  let save: jasmine.Spy<(values: ArchivedValues) => Promise<boolean>>;
  let fixture: ComponentFixture<BeanArchiveSheetComponent>;
  let dismiss: jasmine.Spy;
  /** What somebody has given the bean, as it was told last. */
  let given: Partial<ArchivedValues> | undefined;

  beforeEach(() => {
    given = undefined;
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    save = jasmine.createSpy('save').and.resolveTo(true);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
  });

  function render(
    inputs: Partial<{
      brews: number;
      rated: number;
      asks: { rating: boolean; note: boolean };
      rating: BeanRatingControl;
      note: string;
      left: number;
      frozen: boolean;
      flat: boolean;
      place: BagPlace;
    }> = {},
  ): HTMLElement {
    fixture = TestBed.createComponent(BeanArchiveSheetComponent);
    fixture.componentRef.setInput('name', 'Kiambu AA');
    fixture.componentRef.setInput('brews', inputs.brews ?? 9);
    fixture.componentRef.setInput('rated', inputs.rated ?? 7);
    fixture.componentRef.setInput(
      'asks',
      inputs.asks ?? { rating: true, note: true },
    );
    fixture.componentRef.setInput('rating', inputs.rating ?? STARS);
    fixture.componentRef.setInput('note', inputs.note ?? '');
    fixture.componentRef.setInput('left', inputs.left);
    fixture.componentRef.setInput('frozen', inputs.frozen ?? false);
    fixture.componentRef.setInput('flat', inputs.flat ?? false);
    fixture.componentRef.setInput('place', inputs.place);
    fixture.componentRef.setInput(
      'given',
      (values: Partial<ArchivedValues>) => (given = values),
    );
    fixture.componentRef.setInput('language', 'de');
    fixture.componentRef.setInput('save', save);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const modal = document.createElement('ion-modal');
    (modal as unknown as { dismiss: jasmine.Spy }).dismiss = dismiss;
    modal.appendChild(element);
    document.body.appendChild(modal);
    return element;
  }

  afterEach(() =>
    document.querySelectorAll('ion-modal').forEach((m) => m.remove()),
  );

  function buttons(element: HTMLElement): HTMLElement[] {
    return [...element.querySelectorAll<HTMLElement>('.bq-answers ion-button')];
  }

  it('names the bean, what stays and where it is found, with the suggestion as the description of the stars', () => {
    const element = render();

    expect(element.querySelector('h1')?.textContent?.trim()).toBe(
      '„Kiambu AA“ archivieren?',
    );
    expect(element.querySelector('#bean-archive-lead')?.textContent).toBe(
      'Deine 9 Brühungen bleiben. Du findest die Bohne im Filter unter „Archiv“.',
    );
    const stars = element.querySelector('[role="radiogroup"]');
    expect(stars?.getAttribute('aria-describedby')).toBe('bean-archive-hint');
    expect(element.querySelector('#bean-archive-hint')?.textContent).toBe(
      'Vorschlag aus 7 bewerteten Brühungen',
    );
    expect(
      element.querySelector('[role="radio"][aria-checked="true"]'),
    ).not.toBeNull();
    expect(buttons(element).map((one) => one.textContent?.trim())).toEqual([
      'Archivieren',
      'Abbrechen',
    ]);
  });

  it('says one brew in the singular and leaves it out for a bean without brews', () => {
    expect(
      render({ brews: 1 }).querySelector('#bean-archive-lead')?.textContent,
    ).toBe(
      'Deine Brühung bleibt. Du findest die Bohne im Filter unter „Archiv“.',
    );
    expect(
      render({ brews: 0 }).querySelector('#bean-archive-lead')?.textContent,
    ).toBe('Du findest die Bohne im Filter unter „Archiv“.');
  });

  it('names the grams left first when it came up after a brew', () => {
    expect(
      render({ left: 4.5, brews: 10 }).querySelector('#bean-archive-lead')
        ?.textContent,
    ).toBe(
      'Noch 4,5\u00a0g übrig – die Packung scheint aufgebraucht. Deine 10 Brühungen bleiben. Du findest die Bohne im Filter unter „Archiv“.',
    );
  });

  it('says the bag went into the freezer when all of it was frozen', () => {
    expect(
      render({ frozen: true, brews: 9 }).querySelector('#bean-archive-lead')
        ?.textContent,
    ).toBe(
      'Alles eingefroren. Deine 9 Brühungen bleiben. Du findest die Bohne im Filter unter „Archiv“.',
    );
  });

  /** A copy on the page to measure, as neither the modal nor its content draw what they hold here. */
  function drawn(element: HTMLElement, selector: string): HTMLElement {
    return document.body.appendChild(
      element.querySelector(selector).cloneNode(true),
    ) as HTMLElement;
  }

  it('heads the rating with its label over the stars and shows the number after them', () => {
    const rating = drawn(render(), '.rating');
    const label = rating.querySelector<HTMLElement>('.label');
    const stars = rating.querySelector<HTMLElement>('app-star-rating');

    expect(label.textContent.trim()).toBe('Bewertung');
    expect(getComputedStyle(label).fontWeight).toBe('600');
    // The label stands above the stars, not beside them.
    expect(label.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      stars.getBoundingClientRect().top + 1,
    );
    expect(rating.querySelector('.stars .number').textContent.trim()).toBe('4');
    rating.remove();

    const unrated = render({ rating: { ...STARS, value: 0 } });
    expect(unrated.querySelector('.number').textContent.trim()).toBe('–');
  });

  it('hyphenates only a word wider than the line in its sentence', () => {
    const lead = drawn(render(), '#bean-archive-lead');

    expect(
      getComputedStyle(lead).getPropertyValue('hyphenate-limit-chars'),
    ).toBe('16 6 6');
    lead.remove();
  });

  it('stores the chosen rating and the note, then closes with them', async () => {
    const element = render({ note: 'Johannisbeere' });
    element.querySelectorAll<HTMLElement>('[role="radio"]')[1].click();
    fixture.detectChanges();
    expect(element.querySelector('#bean-archive-hint')).toBeNull();

    buttons(element)[0].click();
    await new Promise((done) => setTimeout(done));

    expect(save).toHaveBeenCalledOnceWith({
      rating: 2,
      note: 'Johannisbeere',
    });
    expect(dismiss).toHaveBeenCalledOnceWith(
      { rating: 2, note: 'Johannisbeere' },
      'archived',
    );
  });

  it('stays open when storing fails', async () => {
    save.and.resolveTo(false);
    const element = render();

    buttons(element)[0].click();
    await new Promise((done) => setTimeout(done));

    expect(save).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('closes without an answer on Cancel', async () => {
    const element = render();

    buttons(element)[1].click();
    await new Promise((done) => setTimeout(done));

    expect(save).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('steps a rating off the stars and leaves out what the bean form hides', () => {
    const stepped = render({
      rating: { value: 8, max: 10, step: 0.5, stars: false },
      asks: { rating: true, note: false },
    });
    expect(stepped.querySelector('app-stepper')).not.toBeNull();
    expect(stepped.querySelector('app-star-rating')).toBeNull();
    expect(stepped.querySelector('app-cell')).toBeNull();

    const noteOnly = render({ asks: { rating: false, note: true } });
    expect(noteOnly.querySelector('.rating')).toBeNull();
    expect(noteOnly.querySelector('#bean-archive-hint')).toBeNull();
    expect(noteOnly.querySelector('app-cell')).not.toBeNull();
  });

  it('keeps the rating and note it was opened with for a field it does not ask', async () => {
    const element = render({
      asks: { rating: false, note: true },
      rating: { value: 3, max: 5, step: 1, stars: true },
      note: 'Alt',
    });

    buttons(element)[0].click();
    await new Promise((done) => setTimeout(done));

    expect(save).toHaveBeenCalledOnceWith({ rating: 3, note: 'Alt' });
  });

  it('tells what somebody gives the bean with each change, and nothing that was only suggested', () => {
    const element = render({ note: 'Johannisbeere' });
    expect(given).toBeUndefined();

    const note = element.querySelector('textarea');
    note.value = 'Johannisbeere, süß';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    expect(given).toEqual({ note: 'Johannisbeere, süß' });

    element.querySelectorAll<HTMLElement>('[role="radio"]')[1].click();
    expect(given).toEqual({ rating: 2, note: 'Johannisbeere, süß' });
    note.value = 'Johannisbeere';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    expect(given).toEqual({ rating: 2 });
  });

  describe('as in the form of a brew', () => {
    const keys = (element: HTMLElement) => [
      ...element.querySelectorAll<HTMLElement>('app-sheet-keys button'),
    ];
    const settled = () => new Promise((done) => setTimeout(done));

    it('says which of several bags it is about, and keeps or archives the bean', () => {
      const element = render({ flat: true, place: { at: 1, of: 2 }, left: 3 });

      expect(element.querySelector('.place').textContent).toBe('1 von 2');
      expect(keys(element).map((key) => key.textContent.trim())).toEqual([
        'Behalten',
        'Archivieren',
      ]);
      expect(buttons(element)).toEqual([]);
      const note = element.querySelector('textarea');
      expect(note.placeholder).toBe('Füge Notizen zu dieser Bohne hinzu');
      expect(
        render({ flat: true, left: 3 }).querySelector('.place'),
      ).toBeNull();
    });

    it('archives with what was given, once for two taps', async () => {
      const element = render({ flat: true });
      element.querySelectorAll<HTMLElement>('[role="radio"]')[1].click();
      const [, archive] = keys(element);

      archive.click();
      archive.click();
      await settled();

      expect(save).toHaveBeenCalledOnceWith({ rating: 2, note: '' });
      expect(dismiss).toHaveBeenCalledOnceWith(
        { rating: 2, note: '' },
        'archived',
      );
    });

    it('closes without archiving on "Keep"', async () => {
      const [keep] = keys(render({ flat: true }));

      keep.click();
      await settled();

      expect(save).not.toHaveBeenCalled();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    });

    it('takes half stars where the rating has them', () => {
      const element = render({
        flat: true,
        rating: { value: 4.5, max: 5, step: 0.5, stars: true, half: true },
      });

      expect(element.querySelector('.number').textContent).toBe('4,5');
      const stars = element.querySelectorAll<HTMLElement>('[role="radio"]');
      stars[1].click();
      stars[1].click();
      expect(given).toEqual({ rating: 1.5 });
    });
  });

  it('names itself with the number of the bag, for whoever hears it come', async () => {
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      querySelector: (): null => null,
      onWillDismiss: () => Promise.resolve({ role: 'gesture' }),
    });

    const answer = await BeanArchiveSheetComponent.ask(
      { create } as unknown as ModalController,
      TestBed.inject(TranslateService),
      false,
      {
        name: 'Kiambu AA',
        brews: 0,
        rated: 0,
        asks: { rating: true, note: true },
        rating: STARS,
        note: '',
        language: 'de',
        flat: true,
        place: { at: 2, of: 2 },
        save,
      },
    );

    expect(answer).toBeUndefined();
    const { htmlAttributes, cssClass } = create.calls.mostRecent().args[0];
    expect(htmlAttributes).toEqual({
      'aria-label': '„Kiambu AA“ archivieren?, 2 von 2',
    });
    expect(cssClass).toContain('bq-sheet--flat');
  });

  it('opens as a sheet named by its title, the focus on that title', async () => {
    const title = document.createElement('h1');
    title.tabIndex = -1;
    document.body.appendChild(title);
    const create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      querySelector: (selector: string) => (selector === 'h1' ? title : null),
      onWillDismiss: () =>
        Promise.resolve({ data: { rating: 1, note: '' }, role: 'archived' }),
    });

    const answer = await BeanArchiveSheetComponent.ask(
      { create } as unknown as ModalController,
      TestBed.inject(TranslateService),
      false,
      {
        name: 'Kiambu AA',
        brews: 0,
        rated: 0,
        asks: { rating: true, note: true },
        rating: STARS,
        note: '',
        language: 'de',
        save,
      },
    );

    expect(answer).toEqual({ rating: 1, note: '' });
    expect(document.activeElement).toBe(title);
    title.remove();
    expect(create.calls.mostRecent().args[0].htmlAttributes).toEqual({
      'aria-label': '„Kiambu AA“ archivieren?',
    });
  });
});
