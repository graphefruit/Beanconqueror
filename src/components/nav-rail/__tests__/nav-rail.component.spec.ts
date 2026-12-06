import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { homeNavItems, HomeTab } from '../../../app/home/home-nav';
import en from '../../../assets/i18n/en.json';
import { accessibleName } from '../../../test-utils/accessible-name';
import { NavRailComponent } from '../nav-rail.component';

/**
 * The navigation rail of landscape tablets: the tab bar's sections as links in
 * a named navigation landmark, the current one marked for screen readers.
 * e2e/nav-rail.spec.ts checks when it replaces the tab bar.
 */
describe('NavRailComponent', () => {
  let fixture: ComponentFixture<NavRailComponent>;

  function open(selected: HomeTab | undefined, complete = true): HTMLElement {
    TestBed.configureTestingModule({
      imports: [NavRailComponent, TranslateModule.forRoot()],
    });
    TestBed.overrideComponent(NavRailComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(NavRailComponent);
    fixture.componentRef.setInput(
      'items',
      homeNavItems({
        beansExist: complete,
        preparationsExist: complete,
        millsExist: complete,
      }),
    );
    fixture.componentRef.setInput('selected', selected);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function links(rail: HTMLElement): HTMLAnchorElement[] {
    return [...rail.querySelectorAll('a')];
  }

  it('is a named navigation landmark with the sections in tab order', () => {
    const rail = open('dashboard');

    const nav = rail.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Main');
    expect(links(rail).map(accessibleName)).toEqual([
      'Home',
      'Brews',
      'Beans',
      'Profile',
    ]);
    expect(links(rail).map((link) => link.getAttribute('href'))).toEqual([
      '/home/dashboard',
      '/home/brews',
      '/home/beans',
      '/home/profile',
    ]);
  });

  it('marks only the current section as the current page', () => {
    const rail = open('beans');

    expect(
      links(rail).map((link) => link.getAttribute('aria-current')),
    ).toEqual([null, null, 'page', null]);

    fixture.componentRef.setInput('selected', 'brews');
    fixture.detectChanges();
    expect(
      links(rail).map((link) => link.getAttribute('aria-current')),
    ).toEqual([null, 'page', null, null]);
  });

  it('says what a red mark means and hides the mark itself', () => {
    const rail = open('dashboard', false);

    expect(links(rail).map(accessibleName)).toEqual([
      'Home',
      'Brews',
      'Beans, no available bean',
      'Profile, a preparation method or grinder is missing',
    ]);
    const marks = [...rail.querySelectorAll('.nav-rail-mark')];
    expect(marks.length).toBe(2);
    for (const mark of marks) {
      expect(mark.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('registers the ionicons of its sections itself', () => {
    // HomePage registers them as well; drop them so this checks the rail alone.
    const icons = (window as { Ionicons?: { map: Map<string, string> } })
      .Ionicons?.map;
    icons?.delete('person-outline');

    open('dashboard');

    expect(icons?.has('person-outline')).toBeTrue();
  });

  it('hands a chosen section to the tabs instead of following the link', () => {
    const rail = open('dashboard');
    const chosen: HomeTab[] = [];
    fixture.componentInstance.choose.subscribe((tab) => chosen.push(tab));

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    links(rail)[2].dispatchEvent(click);

    expect(chosen).toEqual(['beans']);
    expect(click.defaultPrevented).toBeTrue();
  });
});
