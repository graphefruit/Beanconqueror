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
    expect(cards().length).toBe(17);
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
      'Copyright (c) 2015-present Ionic',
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

  async function paragraphsOf(title: string): Promise<string[]> {
    const card = cards().find((one) =>
      one.querySelector('h2').textContent.includes(title),
    );
    toggle(card).click();
    await fixture.whenStable();
    return Array.from(
      card.querySelectorAll('ion-card-content p'),
      (paragraph) => paragraph.textContent,
    );
  }

  it('holds the whole licence of the font of the digits, each condition in a paragraph', async () => {
    const paragraphs = await paragraphsOf('Barlow');
    expect(paragraphs[0]).toContain(
      'Copyright 2017 The Barlow Project Authors',
    );
    expect(paragraphs.filter((text) => /^\d\) /.test(text)).length).toBe(5);
    expect(paragraphs.at(-1)).toContain('OTHER DEALINGS IN THE FONT SOFTWARE.');
  });

  it('holds both licences that come with the icons of Nodo, in paragraphs', async () => {
    const paragraphs = await paragraphsOf('Nodo');
    const beginning = (words: string) =>
      paragraphs.filter((text) => text.startsWith(words));
    expect(beginning('Copyright')).toEqual([
      'Copyright (c) 2026 Nodo Icons',
      'Copyright (c) 2026 Davide',
    ]);
    expect(beginning('Permission is hereby granted').length).toBe(2);
  });

  it('names the sources of the icons, and none that is no longer used', async () => {
    const titles = cards().map((card) =>
      card.querySelector('h2').textContent.trim(),
    );
    expect(titles).toContain('Ionicons');
    expect(titles).toContain('IconOven Icons');
    expect(titles.join()).not.toMatch(/icons ?8/i);
    expect((await paragraphsOf('IconOven')).join()).toContain(
      'Copyright (c) 2026 Appic Marketing LLC (IconOven)',
    );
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

  it('starts its rows below the title of their card', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--bq-gutter', '16px');
    const row = getComputedStyle(projectLink(cards()[0]));

    expect(row.getPropertyValue('--padding-start').trim()).toBe('16px');
    expect(row.getPropertyValue('--padding-end').trim()).toBe('16px');
  });
});
