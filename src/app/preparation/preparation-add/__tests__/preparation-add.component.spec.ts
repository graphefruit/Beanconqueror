import {
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

import {
  TranslateModule,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { TypeGridComponent } from '../../../../components/ui/type-grid/type-grid.component';
import { SearchbarNameDirective } from '../../../../directive/searchbar-name.directive';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { PreparationAddComponent } from '../preparation-add.component';

@Component({ selector: 'app-preparation-form', template: '' })
class FormStub {
  public readonly type = input<string>();
  public readonly hideToastMessage = input(false);
}

describe('PreparationAddComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: IonModalToken, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    // The form is imported by forwardRef, so the imports are set anew.
    TestBed.overrideComponent(PreparationAddComponent, {
      set: {
        imports: [
          TranslatePipe,
          TypeGridComponent,
          FormStub,
          IonButton,
          IonButtons,
          IonContent,
          IonHeader,
          IonIcon,
          IonSearchbar,
          SearchbarNameDirective,
          IonTitle,
          IonToolbar,
        ],
      },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(props: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(PreparationAddComponent);
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  const element = (fixture: { nativeElement: unknown }) =>
    fixture.nativeElement as HTMLElement;
  const tile = (fixture: { nativeElement: unknown }, name: string) =>
    element(fixture).querySelector<HTMLButtonElement>(
      `.tile[aria-label^="${name}"]`,
    );

  it('is "New method" with the types in their groups, machines named with how they are reached', async () => {
    const fixture = await render();
    const titles = [...element(fixture).querySelectorAll('h2')].map((h) =>
      h.textContent?.trim(),
    );

    expect(
      element(fixture).querySelector('[role="heading"]')?.textContent?.trim(),
    ).toBe(en.PREPARATION_FORM_NEW_TITLE);
    expect(titles).toEqual([
      en.PREPARATION_STYLE_POUR_OVER,
      en.PREPARATION_STYLE_FULL_IMMERSION,
      en.PREPARATION_STYLE_ESPRESSO,
      en.PREPARATION_STYLE_PERCOLATION,
    ]);
    expect(tile(fixture, 'Xenia')?.getAttribute('aria-label')).toBe(
      'Xenia, Machine, Wi-Fi',
    );
    expect(tile(fixture, 'V60')?.hasAttribute('aria-pressed')).toBeFalse();
    // A machine with a photo shows it, not the portafilter.
    expect(
      tile(fixture, 'Xenia')
        ?.querySelector('.bq-illu img')
        ?.getAttribute('src'),
    ).toBe('assets/custom-ion-icons/beanconqueror-preparation-xenia.svg');
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).toHaveBeenCalledOnceWith('PREPARATION', 'ADD');
  });

  it('keeps the types whose name a word starts with the search', async () => {
    const fixture = await render();
    element(fixture)
      .querySelector('ion-searchbar')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'press' } }),
      );
    await fixture.whenStable();

    const names = [...element(fixture).querySelectorAll('.tile')].map((t) =>
      t.getAttribute('aria-label'),
    );
    expect(names).toEqual(
      jasmine.arrayWithExactContents(['French Press', 'Delter Press']),
    );
  });

  it('opens the form of a new method of the tapped type in the same dialog', async () => {
    const fixture = await render({ hide_toast_message: true });

    tile(fixture, 'Chemex')?.click();
    await fixture.whenStable();

    const form = element(fixture).querySelector('app-preparation-form');
    expect(form).not.toBeNull();
    expect(element(fixture).querySelector('app-type-grid')).toBeNull();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('as "Change type" names the method, presses its type and closes with the tapped one', async () => {
    const fixture = await render({
      current: PREPARATION_TYPES.V60,
      methodName: 'V60 02',
    });

    expect(element(fixture).querySelector('.intro')?.textContent).toContain(
      'V60 02',
    );
    expect(tile(fixture, 'V60')?.getAttribute('aria-pressed')).toBe('true');
    tile(fixture, 'Chemex')?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(
      PREPARATION_TYPES.CHEMEX,
      'choose',
    );
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('closes without a type', async () => {
    const fixture = await render();

    element(fixture)
      .querySelector<HTMLElement>('ion-buttons ion-button')
      ?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
  });

  it('names its search after what it searches, not "search text"', async () => {
    const fixture = await render();
    const search = fixture.debugElement.query(
      By.directive(SearchbarNameDirective),
    );

    expect(search?.injector.get(SearchbarNameDirective).searchName()).toBe(
      'Search types',
    );
  });
});
