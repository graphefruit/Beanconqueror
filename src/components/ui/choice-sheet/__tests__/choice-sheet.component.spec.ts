import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  choiceLabel,
  ChoiceOption,
  ChoiceSheetComponent,
  CHOSEN_ROLE,
  LINK_ROLE,
} from '../choice-sheet.component';

const OPTIONS: readonly ChoiceOption<string>[] = [
  { value: 'LIGHT', label: 'LIGHT_KEY' },
  { value: 'DARK', label: 'DARK_KEY', hint: 'HINT_KEY' },
];

describe('ChoiceSheetComponent', () => {
  let fixture: ComponentFixture<ChoiceSheetComponent<string>>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [ChoiceSheetComponent],
    });
    TestBed.overrideComponent(ChoiceSheetComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      CLOSE: 'Close',
      LIGHT_KEY: 'Light',
      DARK_KEY: 'Dark',
      HINT_KEY: 'Easy on the eyes',
      GROUP_KEY: 'Night',
    });
    translate.use('en');
    fixture = TestBed.createComponent(ChoiceSheetComponent<string>);
    fixture.componentRef.setInput('title', 'Appearance');
    fixture.componentRef.setInput('options', OPTIONS);
    fixture.componentRef.setInput('value', 'DARK');
    // The sheet sits in the modal that opened it.
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(fixture.nativeElement as HTMLElement);
    document.body.append(modal);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    modal.remove();
  });

  it('shows the setting as title and its values as radio buttons, the chosen one marked', () => {
    expect(element().querySelector('h1')?.textContent).toBe('Appearance');
    const radios = [...element().querySelectorAll('ion-radio')];
    expect(
      radios.map((radio) =>
        [...radio.querySelectorAll('span')].map((each) => each.textContent),
      ),
    ).toEqual([['Light'], ['Dark', 'Easy on the eyes']]);
    expect(
      (
        element().querySelector('ion-radio-group') as HTMLElement & {
          value: string;
        }
      ).value,
    ).toBe('DARK');
  });

  it('makes the card round the radio buttons no list, as a list may not hold them', () => {
    const list = element().querySelector('ion-radio-group ion-list');
    expect(list.getAttribute('role')).toBe('none');
  });

  it('closes with the chosen value', () => {
    const group = element().querySelector('ion-radio-group');
    group.dispatchEvent(
      new CustomEvent('ionChange', { detail: { value: 'LIGHT' } }),
    );

    expect(modal.dismiss).toHaveBeenCalledOnceWith('LIGHT', CHOSEN_ROLE);
  });

  it('stays open while the arrow keys move through the values, so a keyboard reaches every one', () => {
    const group = element().querySelector('ion-radio-group');
    // Ionic checks the next radio on an arrow key and reports it as a change.
    group.dispatchEvent(
      new CustomEvent('ionChange', {
        detail: {
          value: 'LIGHT',
          event: new KeyboardEvent('keydown', { key: 'ArrowUp' }),
        },
      }),
    );

    expect(modal.dismiss).not.toHaveBeenCalled();
  });

  for (const key of ['Enter', ' ']) {
    it(`closes with the focused value on ${key === ' ' ? 'Space' : key}`, () => {
      const radio = element().querySelector('ion-radio') as HTMLElement & {
        value: string;
      };
      radio.value = 'LIGHT';
      radio.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

      expect(modal.dismiss).toHaveBeenCalledOnceWith('LIGHT', CHOSEN_ROLE);
    });
  }

  it('closes without a value from its close button', () => {
    const close = element().querySelector('app-sheet-head button.close');
    expect(close.getAttribute('aria-label')).toBe('Close');
    (close as HTMLElement).click();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('keeps the values in one card without heads', () => {
    expect(element().querySelectorAll('h2, [role="group"]').length).toBe(0);
    expect(element().querySelectorAll('ion-list').length).toBe(1);
  });

  it('puts the values below a head into a card of their own named by it, all in one choice', () => {
    fixture.componentRef.setInput('options', [
      OPTIONS[0],
      { ...OPTIONS[1], head: 'GROUP_KEY' },
    ]);
    fixture.detectChanges();

    expect(element().querySelectorAll('ion-list').length).toBe(2);
    const groups = [...element().querySelectorAll('[role="group"]')];
    expect(groups.length).toBe(1);
    const head = element().querySelector('h2');
    expect(head.textContent.trim()).toBe('Night');
    expect(groups[0].getAttribute('aria-labelledby')).toBe(head.id);
    expect(
      [...groups[0].querySelectorAll('ion-radio .label')].map(
        (label) => label.textContent,
      ),
    ).toEqual(['Dark']);
    expect(element().querySelectorAll('ion-radio-group').length).toBe(1);
  });

  it('says first what there is to know, and only where there is something', () => {
    expect(element().querySelector('.intro')).toBeNull();

    fixture.componentRef.setInput('intro', 'HINT_KEY');
    fixture.detectChanges();

    expect(element().querySelector('.intro')?.textContent.trim()).toBe(
      'Easy on the eyes',
    );
  });

  it('shows no row below the values without a link', () => {
    expect(element().querySelectorAll('ion-list').length).toBe(1);
  });

  it('closes with the link role from the row below the values', () => {
    fixture.componentRef.setInput('link', {
      label: 'LIGHT_KEY',
      hint: 'HINT_KEY',
    });
    fixture.detectChanges();
    const row = element()
      .querySelectorAll('ion-list')[1]
      .querySelector('ion-item');
    expect(
      [...row.querySelectorAll('.label, .hint')].map((one) => one.textContent),
    ).toEqual(['Light', 'Easy on the eyes']);
    (row as HTMLElement).click();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, LINK_ROLE);
  });
});

describe('ChoiceSheetComponent with more values than fit', () => {
  async function frames(count: number): Promise<void> {
    for (let i = 0; i < count; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  /** Opens it with the row chosen; tells how far it is from the middle and how far it scrolled. */
  async function opened(chosen: number) {
    const page = document.createElement('div');
    page.style.cssText =
      'position: fixed; inset: 0; height: 400px; display: none; flex-direction: column';
    document.body.append(page);
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ChoiceSheetComponent<number>);
    fixture.componentRef.setInput('title', 'Currency');
    fixture.componentRef.setInput(
      'options',
      Array.from({ length: 187 }, (_, value) => ({
        value,
        label: `Currency ${value}`,
      })),
    );
    fixture.componentRef.setInput('value', chosen);
    const element = fixture.nativeElement as HTMLElement;
    element.style.display = 'contents';
    page.append(element);
    await fixture.whenStable();
    // Ionic shows a sheet some frames after it has rendered what is in it.
    await frames(3);
    page.style.display = 'flex';
    const content = element.querySelector('ion-content');
    const scroller = await content.getScrollElement();
    await frames(20);
    await fixture.whenStable();
    const row = element
      .querySelectorAll('ion-radio')
      [chosen].getBoundingClientRect();
    const shown = scroller.getBoundingClientRect();
    const result = {
      off: Math.abs((row.top + row.bottom - shown.top - shown.bottom) / 2),
      scrolled: scroller.scrollTop,
      isLined: element
        .querySelector('app-sheet-edge span')
        .classList.contains('more'),
    };
    page.remove();
    return result;
  }

  it('opens at the chosen one', async () => {
    const { off, scrolled, isLined } = await opened(120);
    expect(scrolled).toBeGreaterThan(0);
    expect(off).toBeLessThan(2);
    // Rows lie above it from the first moment on.
    expect(isLined).toBeTrue();
  });

  it('opens at its start where the chosen one is in sight there', async () => {
    expect((await opened(1)).scrolled).toBe(0);
  });
});

describe('choiceLabel', () => {
  it('names the chosen value, or shows the value without an option', () => {
    expect(choiceLabel(OPTIONS, 'DARK')).toBe('DARK_KEY');
    expect(choiceLabel(OPTIONS, 'SEPIA')).toBe('SEPIA');
  });
});
