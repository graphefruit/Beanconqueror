import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../classes/settings/settings';
import { BEAN_MIX_ENUM } from '../../../../enums/beans/mix';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  advance,
  flushTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { BeanSortInformationComponent } from '../bean-sort-information.component';

describe('BeanSortInformationComponent', () => {
  let component: BeanSortInformationComponent;
  let fixture: ComponentFixture<BeanSortInformationComponent>;
  let settings: Settings;
  let storedBeans: ReturnType<typeof signal<readonly Partial<Bean>[]>>;

  beforeEach(async () => {
    settings = new Settings();
    storedBeans = signal([]);

    await TestBed.configureTestingModule({
      imports: [BeanSortInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: SettingsStore, useValue: { settings: () => settings } },
        { provide: BeanStore, useValue: { entries: storedBeans } },
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(BeanSortInformationComponent);
    component = fixture.componentInstance;
  });

  function percentageFieldPresent(): boolean {
    const inputs = fixture.nativeElement.querySelectorAll('ion-input');
    return Array.from(inputs).some(
      (input: any) => input.label === 'BEAN_DATA_PERCENTAGE',
    );
  }

  function setBean(beanMix: BEAN_MIX_ENUM): void {
    const bean = new Bean();
    bean.beanMix = beanMix;
    bean.bean_information = [{} as IBeanInformation];
    fixture.componentRef.setInput('data', bean);
    fixture.detectChanges();
  }

  describe('percentage field visibility', () => {
    it('should show percentage field when bean is BLEND and percentage setting is enabled', () => {
      settings.bean_manage_parameters.percentage = true;
      setBean('BLEND' as BEAN_MIX_ENUM);

      expect(percentageFieldPresent()).toBeTrue();
    });

    it('should hide percentage field when bean is SINGLE_ORIGIN', () => {
      settings.bean_manage_parameters.percentage = true;
      setBean('SINGLE_ORIGIN' as BEAN_MIX_ENUM);

      expect(percentageFieldPresent()).toBeFalse();
    });

    it('should hide percentage field when bean is BLEND but percentage setting is disabled', () => {
      settings.bean_manage_parameters.percentage = false;
      setBean('BLEND' as BEAN_MIX_ENUM);

      expect(percentageFieldPresent()).toBeFalse();
    });
  });

  describe('type-ahead suggestions of a blend', () => {
    afterEach(() => {
      uninstallFakeClock();
    });

    beforeEach(() => {
      const storedBean = new Bean();
      storedBean.bean_information = [
        { country: 'Ethiopia' } as IBeanInformation,
      ];
      storedBeans.set([storedBean]);

      const blend = new Bean();
      blend.beanMix = 'BLEND' as BEAN_MIX_ENUM;
      blend.bean_information = [{} as IBeanInformation, {} as IBeanInformation];
      fixture.componentRef.setInput('data', blend);
      fixture.detectChanges();
    });

    function sortCard(sortIndex: number): HTMLElement {
      const host: HTMLElement = fixture.nativeElement;
      return host.querySelectorAll<HTMLElement>('ion-card')[sortIndex];
    }

    function countryField(sortIndex: number): any {
      const inputs = sortCard(sortIndex).querySelectorAll('ion-input');
      return Array.from(inputs).find(
        (input: any) => input.label === 'BEAN_DATA_COUNTRY',
      );
    }

    /** Types into a field the way ion-input reports it. */
    function typeInto(field: any, value: string): void {
      field.value = value;
      field.dispatchEvent(new CustomEvent('ionInput', { bubbles: true }));
      fixture.detectChanges();
    }

    function suggestions(sortIndex: number): string[] {
      const items = sortCard(sortIndex).querySelectorAll('[role="option"]');
      return Array.from(items, (item) => item.textContent.trim());
    }

    it('should list the suggestions only in the sort typed into', () => {
      const field = countryField(1);
      field.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));
      typeInto(field, 'eth');

      expect(suggestions(0)).toEqual([]);
      expect(suggestions(1)).toEqual(['Ethiopia']);
    });

    it('should fill a picked suggestion into the sort typed into', () => {
      const field = countryField(1);
      field.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));
      typeInto(field, 'eth');

      // Picks the first suggestion the page shows, wherever that is.
      fixture.nativeElement.querySelector('[role="option"]').click();

      expect(component.data().bean_information[1].country).toBe('Ethiopia');
      expect(component.data().bean_information[0].country).toBeUndefined();
    });

    it('should keep suggesting in a sort after the same field of another sort was left', async () => {
      installFakeClock();
      const first = countryField(0);
      first.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));
      first.dispatchEvent(new CustomEvent('ionBlur', { bubbles: true }));
      const second = countryField(1);
      second.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));
      await advance(150);

      typeInto(second, 'eth');

      expect(suggestions(1)).toEqual(['Ethiopia']);
      // Lets the live region finish what it announces.
      await flushTimers();
    });

    it('should suggest each value of a list once, at most eight', () => {
      const storedBean = new Bean();
      storedBean.bean_information = [
        { country: 'Kenya, Ethiopia; Rwanda' } as IBeanInformation,
        {
          country:
            'Kenya,Colombia, Costa Rica,Brazil,Peru,Panama,Bolivia,Guatemala',
        } as IBeanInformation,
      ];
      storedBeans.set([storedBean]);
      const field = countryField(1);
      field.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));

      typeInto(field, 'a');

      expect(suggestions(1)).toEqual([
        'Kenya',
        'Ethiopia',
        'Rwanda',
        'Colombia',
        'Costa Rica',
        'Brazil',
        'Panama',
        'Bolivia',
      ]);
    });
  });

  describe('the tools of a blend', () => {
    beforeEach(() => {
      settings.bean_manage_parameters.percentage = true;
      storedBeans.set([]);
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', en);
      translate.use('en');
    });

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function buttons(name: string): HTMLElement[] {
      return Array.from(
        element().querySelectorAll<HTMLElement>(
          `ion-button[aria-label="${name}"]`,
        ),
      );
    }

    function addButton(): HTMLElement | undefined {
      return Array.from(
        element().querySelectorAll<HTMLElement>('ion-button'),
      ).find((button) => button.textContent.trim() === 'Add another bean type');
    }

    function headings(): string[] {
      return Array.from(
        element().querySelectorAll('[role="heading"]'),
        (heading) => heading.textContent.replace(/\s+/g, ' ').trim(),
      );
    }

    function show(beanMix: BEAN_MIX_ENUM, varieties: string[]): void {
      const bean = new Bean();
      bean.beanMix = beanMix;
      bean.bean_information = varieties.map(
        (country) => ({ country, percentage: 50 }) as IBeanInformation,
      );
      fixture.componentRef.setInput('data', bean);
      fixture.detectChanges();
    }

    function percentages(): number {
      return Array.from(element().querySelectorAll('ion-input')).filter(
        (input) => input.label === 'Percentage',
      ).length;
    }

    function countries(): string[] {
      return component
        .data()
        .bean_information.map((information) => information.country);
    }

    function click(button: HTMLElement): void {
      button.click();
      fixture.detectChanges();
    }

    it('gives a single origin bean one variety without the tools of a blend', () => {
      show('SINGLE_ORIGIN' as BEAN_MIX_ENUM, ['Kenya']);

      expect(element().querySelectorAll('ion-card').length).toBe(1);
      expect(headings()).toEqual(['Variety information']);
      expect(percentages()).toBe(0);
      expect(buttons('Copy variety information')).toEqual([]);
      expect(buttons('Delete variety')).toEqual([]);
      expect(addButton()).toBeUndefined();
    });

    it('numbers the varieties of a blend and keeps the only one from being deleted', () => {
      show('BLEND' as BEAN_MIX_ENUM, ['Kenya']);

      expect(headings()).toEqual(['1. Bean Type']);
      expect(percentages()).toBe(1);
      expect(buttons('Copy variety information').length).toBe(1);
      expect(buttons('Delete variety')).toEqual([]);
      expect(addButton()).toBeDefined();
    });

    it('adds an empty variety at the end, which can be deleted', () => {
      show('BLEND' as BEAN_MIX_ENUM, ['Kenya']);

      click(addButton());

      expect(countries()).toEqual(['Kenya', undefined]);
      expect(headings()).toEqual(['1. Bean Type', '2. Bean Type']);
      expect(percentages()).toBe(2);
      expect(buttons('Delete variety').length).toBe(1);
    });

    it('adds a copy of a variety at the end', () => {
      show('BLEND' as BEAN_MIX_ENUM, ['Kenya', 'Peru']);

      click(buttons('Copy variety information')[0]);

      expect(component.data().bean_information).toEqual([
        { country: 'Kenya', percentage: 50 },
        { country: 'Peru', percentage: 50 },
        { country: 'Kenya', percentage: 50 },
      ] as IBeanInformation[]);
      // A copy, so changing it leaves the first variety as it is.
      expect(component.data().bean_information[2]).not.toBe(
        component.data().bean_information[0],
      );
    });

    it('deletes the variety whose button was used, every one but the first', () => {
      show('BLEND' as BEAN_MIX_ENUM, ['Kenya', 'Peru', 'Kenya']);

      const remove = buttons('Delete variety');
      expect(remove.length).toBe(2);
      click(remove[0]);

      expect(countries()).toEqual(['Kenya', 'Kenya']);
    });
  });

  describe('the form of each variety', () => {
    function blendOf(countries: string[]): Bean {
      const bean = new Bean();
      bean.beanMix = 'BLEND' as BEAN_MIX_ENUM;
      bean.bean_information = countries.map(
        (country) => ({ country }) as IBeanInformation,
      );
      fixture.componentRef.setInput('data', bean);
      fixture.detectChanges();
      return bean;
    }

    it('starts from the variety and writes what is changed into it only', () => {
      const bean = blendOf(['Kenya', 'Peru']);
      const before = JSON.stringify(bean);

      expect(component.form.at(1).controls.country.value).toBe('Peru');
      expect(JSON.stringify(bean)).toBe(before);

      component.form.at(1).controls.region.setValue('Cajamarca');

      expect(bean.bean_information).toEqual([
        { country: 'Kenya' },
        { country: 'Peru', region: 'Cajamarca' },
      ] as IBeanInformation[]);
    });

    it('keeps each form on its variety after one before it is deleted', () => {
      const bean = blendOf(['Kenya', 'Peru', 'Brazil']);

      component.deleteSortInformation(1);
      component.form.at(1).controls.farm.setValue('Fazenda Ambiental');

      expect(bean.bean_information).toEqual([
        { country: 'Kenya' },
        { country: 'Brazil', farm: 'Fazenda Ambiental' },
      ] as IBeanInformation[]);
    });

    it('gives an added or copied variety a form of its own', () => {
      const bean = blendOf(['Kenya']);

      component.copyInformation(0);
      component.addAnotherSort();
      component.form.at(1).controls.country.setValue('Kenya AA');
      component.form.at(2).controls.country.setValue('Peru');

      expect(bean.bean_information).toEqual([
        { country: 'Kenya' },
        { country: 'Kenya AA' },
        { country: 'Peru' },
      ] as IBeanInformation[]);
    });

    it('gives every field of a variety its own name', () => {
      for (const key of Object.keys(settings.bean_manage_parameters)) {
        settings.bean_manage_parameters[key] = true;
      }
      blendOf(['Kenya']);

      const names = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-input'),
        (input) => input.getAttribute('name'),
      ).filter(Boolean);

      expect(names.length).toBe(11);
      expect(new Set(names).size).toBe(names.length);
    });

    it('shows a green bean with one variety and without the tools of a blend', () => {
      const greenBean = new GreenBean();
      greenBean.bean_information = [{ country: 'Kenya' } as IBeanInformation];
      fixture.componentRef.setInput('data', greenBean);
      fixture.detectChanges();

      expect(component.form.length).toBe(1);
      expect(
        (fixture.nativeElement as HTMLElement).querySelectorAll('ion-button')
          .length,
      ).toBe(0);
    });
  });
});
