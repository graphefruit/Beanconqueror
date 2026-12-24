import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import english from '../../../../assets/i18n/en.json';
import { tap } from '../../../../test-utils/tap';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';

for (const [page, title, id] of [
  [BrewNewPage, 'New brew', 'brew-add'],
  [BrewStoredPage, 'Edit brew', 'brew-edit'],
] as const) {
  describe(page.name, () => {
    let dismiss: jasmine.Spy;
    let element: HTMLElement;

    beforeEach(async () => {
      dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
      TestBed.configureTestingModule({
        providers: [
          provideTranslateService(),
          { provide: ModalController, useValue: { dismiss } },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', english);
      translate.use('en');
      const fixture = TestBed.createComponent<BrewNewPage | BrewStoredPage>(
        page,
      );
      await fixture.whenStable();
      element = fixture.nativeElement as HTMLElement;
    });

    it('says in its one heading what it is', () => {
      const headings = [
        ...element.querySelectorAll('h1, [role=heading][aria-level="1"]'),
      ];

      expect(headings.map((heading) => heading.textContent.trim())).toEqual([
        title,
      ]);
    });

    it('closes the dialog it stands in with "Back"', () => {
      tap(element, 'Back');

      expect(dismiss).toHaveBeenCalledOnceWith(undefined, undefined, id);
    });
  });
}
