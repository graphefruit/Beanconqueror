import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { UIHelper } from '../../../../services/uiHelper';
import { LicencesComponent } from '../licences.component';

describe('LicencesComponent', () => {
  let fixture: ComponentFixture<LicencesComponent>;
  let openExternalWebpage: jasmine.Spy;

  beforeEach(async () => {
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    TestBed.configureTestingModule({
      imports: [LicencesComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIHelper, useValue: { openExternalWebpage } },
      ],
    });
    TestBed.overrideComponent(LicencesComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(LicencesComponent);
    await fixture.whenStable();
  });

  function cards(): HTMLElement[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('ion-card'),
    );
  }

  function toggle(card: HTMLElement): HTMLElement {
    return card.querySelector('ion-item[itembutton]');
  }

  function projectLink(card: HTMLElement): HTMLElement {
    return card.querySelectorAll('ion-item')[1];
  }

  it('lists every licence with its title as a heading and its text closed', () => {
    expect(cards().length).toBe(16);
    expect(cards()[0].querySelector('h2').textContent.trim()).toBe(
      'Ionic Framework',
    );
    expect(cards().some((card) => card.querySelector('ion-card-content'))).toBe(
      false,
    );
  });

  it('names each toggle after its licence and tells whether it is open', async () => {
    const [first, second] = cards();
    expect(toggle(first).textContent).toContain('INFO_HELP.LICENCE_TEXT');
    expect(toggle(second).getAttribute('aria-expanded')).toBe('false');
    expect(toggle(second).getAttribute('role')).toBe('button');

    toggle(second).click();
    await fixture.whenStable();

    expect(toggle(second).getAttribute('aria-expanded')).toBe('true');
    const text = second.querySelector('ion-card-content');
    expect(toggle(second).getAttribute('aria-controls')).toBe(text.id);
    expect(toggle(first).getAttribute('aria-expanded')).toBe('false');
  });

  it('opens and closes only the licence tapped', async () => {
    const [first, second] = cards();
    toggle(second).click();
    await fixture.whenStable();
    expect(first.querySelector('ion-card-content')).toBeNull();
    expect(second.querySelector('ion-card-content').textContent).toContain(
      'MIT License',
    );
    expect(
      second.querySelector('ion-icon[slot="start"]').getAttribute('name'),
    ).toBe('chevron-up-outline');

    toggle(second).click();
    await fixture.whenStable();
    expect(second.querySelector('ion-card-content')).toBeNull();
    expect(
      second.querySelector('ion-icon[slot="start"]').getAttribute('name'),
    ).toBe('chevron-down-outline');
  });

  it('opens the project page of a licence', async () => {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    projectLink(cards()[0]).dispatchEvent(click);
    await fixture.whenStable();

    expect(openExternalWebpage).toHaveBeenCalledOnceWith(
      'https://ionicframework.com/',
    );
    expect(click.defaultPrevented).toBe(true);
    expect(cards()[0].querySelector('ion-card-content')).toBeNull();
  });
});
