import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { ItemExpandedDirective } from '../../../../directive/item-expanded.directive';
import { UIHelper } from '../../../../services/uiHelper';
import { LicencesComponent } from '../licences.component';

describe('LicencesComponent', () => {
  let fixture: ComponentFixture<LicencesComponent>;
  let openExternalWebpage: jasmine.Spy;

  beforeEach(async () => {
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    TestBed.configureTestingModule({
      imports: [LicencesComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: UIHelper, useValue: { openExternalWebpage } },
      ],
    });
    // Ionic's items do not render in unit tests; the directive has its own.
    TestBed.overrideComponent(LicencesComponent, {
      remove: { imports: [ItemExpandedDirective] },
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
    return card.querySelectorAll('ion-item')[1];
  }

  it('lists every licence with its title and its text closed', () => {
    expect(cards().length).toBe(16);
    expect(cards()[0].querySelector('ion-title').textContent.trim()).toBe(
      'Ionic Framework',
    );
    expect(cards().some((card) => card.querySelector('ion-card-content'))).toBe(
      false,
    );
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
    const title = cards()[0].querySelector('ion-item') as HTMLElement;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    title.dispatchEvent(click);
    await fixture.whenStable();

    expect(openExternalWebpage).toHaveBeenCalledOnceWith(
      'https://ionicframework.com/',
    );
    expect(click.defaultPrevented).toBe(true);
    expect(cards()[0].querySelector('ion-card-content')).toBeNull();
  });
});
