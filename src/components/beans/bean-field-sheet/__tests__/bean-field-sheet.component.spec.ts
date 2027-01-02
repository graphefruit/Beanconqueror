import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { BeanManageParameter } from '../../../../classes/parameter/beanManageParameter';
import { CardGroup } from '../../../../interfaces/parameter/iCardLevel';
import { BeanFieldKey } from '../../../../stores/beans/bean-field-rows-rules';
import { beanFieldRow } from '../../../../stores/beans/bean-field-section-rules';
import {
  BeanFieldSheetComponent,
  BeanFieldSheetHost,
  ON_CARD_ROLE,
} from '../bean-field-sheet.component';

describe('BeanFieldSheetComponent', () => {
  let fixture: ComponentFixture<BeanFieldSheetComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };
  const set = signal(new BeanManageParameter());

  function host(level?: CardGroup): BeanFieldSheetHost {
    return {
      field: (key) => beanFieldRow(set(), key),
      level: () => level,
      switchInForm: (key, on) => {
        set.update((all) => ({ ...all, [key]: on }) as BeanManageParameter);
        return Promise.resolve();
      },
    };
  }

  beforeEach(() => {
    set.set(new BeanManageParameter());
    TestBed.configureTestingModule({
      imports: [BeanFieldSheetComponent],
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  afterEach(() => modal?.remove());

  async function open(key: BeanFieldKey, level?: CardGroup): Promise<void> {
    fixture = TestBed.createComponent(BeanFieldSheetComponent);
    fixture.componentRef.setInput('list', host(level));
    fixture.componentRef.setInput('key', key);
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(fixture.nativeElement as HTMLElement);
    document.body.append(modal);
    await fixture.whenStable();
  }

  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  /** What is seen and read, not the room that is kept. */
  const shown = () =>
    (fixture.nativeElement as HTMLElement).querySelector(
      '.body > div:not(.room)',
    );
  const body = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.body');
  const effects = () =>
    [...(shown()?.querySelectorAll('.effects :is(h2, li)') ?? [])].map(words);

  it('says what the field records, its switch, its place on the card and what goes with it', async () => {
    await open('aromatics', 'standard');

    expect(
      words((fixture.nativeElement as HTMLElement).querySelector('h1')),
    ).toBe(de.BEAN_DATA_AROMATICS);
    expect(words(shown()?.querySelector('p.hint'))).toBe(
      de.BEAN_DATA_AROMATICS_TOOLTIP,
    );
    expect(shown()?.querySelector('ion-toggle')?.checked).toBeTrue();
    expect(words(shown()?.querySelector('[data-row=card]'))).toBe(
      `${de.FIELDS_SHEET_ON_CARD} ${de.CARD_LEVEL_FROM_STANDARD}`,
    );
    expect(effects()).toEqual([de.FIELDS_EFFECTS_ON, de.FIELDS_EFFECT_AI]);
  });

  it('says of a field that is off where it lies and what it would do, at the same height', async () => {
    await open('openDate', 'none');
    const before = body()?.offsetHeight;
    expect(words(shown()?.querySelector('app-switch-row .hint'))).toBe(
      de.FIELDS_BEAN_OFF,
    );
    expect(effects()).toEqual([
      de.FIELDS_EFFECTS_OFF,
      de.FIELDS_EFFECT_OPEN_DATE,
      de.FIELDS_EFFECT_SORT,
    ]);

    shown()
      ?.querySelector('ion-toggle')
      ?.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    await fixture.whenStable();

    expect(set().openDate).toBeTrue();
    expect(words(shown()?.querySelector('app-switch-row'))).toBe(
      de.PREPARATION_FIELD_IN_FORM,
    );
    expect(effects()[0]).toBe(de.FIELDS_EFFECTS_ON);
    expect(body()?.offsetHeight).toBe(before);
  });

  it('has no switch for the photos and what a bean needs, and no part without effects', async () => {
    await open('attachments');
    expect(shown()?.querySelector('ion-toggle')).toBeNull();
    expect(words(shown()?.querySelector('.rows'))).toBe(
      `${de.PREPARATION_FIELD_IN_FORM} ${de.FIELDS_BEAN_PHOTO}`,
    );
    expect(shown()?.querySelector('[data-row=card]')).toBeNull();
    expect(shown()?.querySelector('.effects')).toBeNull();
  });

  it('closes to go on with the value on the card', async () => {
    await open('cost', 'detailed');

    shown()?.querySelector<HTMLElement>('[data-row=card]')?.click();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, ON_CARD_ROLE);
  });
});
