import { TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { DeleteSheetComponent } from '../delete-sheet.component';

describe('DeleteSheetComponent', () => {
  it('names the brews and closes with the answer chosen', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      DELETE_SHEET_TITLE_OTHER: 'Wird in {{count}} Brühungen verwendet',
      DELETE_SHEET_TEXT_OTHER:
        'Löschen entfernt auch diese {{count}} Brühungen.',
      DELETE_SHEET_ARCHIVE: 'Stattdessen archivieren',
      MILL_DELETE_SHEET_DELETE_OTHER: 'Mühle und {{count}} Brühungen löschen',
    });
    translate.use('de');
    const fixture = TestBed.createComponent(DeleteSheetComponent);
    fixture.componentRef.setInput('brews', 3);
    fixture.componentRef.setInput('deletePlural', 'MILL_DELETE_SHEET_DELETE');
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);

    expect(element.querySelector('h1').textContent.trim()).toBe(
      'Wird in 3 Brühungen verwendet',
    );
    expect(element.querySelector('p').textContent).toBe(
      'Löschen entfernt auch diese 3 Brühungen.',
    );
    // The text right below the head (V4 B2), not 16 + 16 further down;
    // copies on the page, as the modal does not draw what it holds here.
    const [text, content] = ['p', 'ion-content'].map((selector) =>
      document.body.appendChild(element.querySelector(selector).cloneNode()),
    ) as HTMLElement[];
    expect(getComputedStyle(text).marginTop).toBe('0px');
    expect(getComputedStyle(content).getPropertyValue('--padding-top')).toBe(
      '0',
    );
    text.remove();
    content.remove();
    const [, archive, remove] = [
      element.querySelector<HTMLElement>('app-sheet-head button.close'),
      ...element.querySelectorAll<HTMLElement>('ion-button'),
    ];
    expect(archive.textContent.trim()).toBe('Stattdessen archivieren');
    expect(remove.textContent.trim()).toBe('Mühle und 3 Brühungen löschen');
    // V4 B2: the main answer over the full width, deleting with the bin.
    expect(archive.getAttribute('expand')).toBe('block');
    expect(remove.querySelector('ion-icon')?.getAttribute('name')).toBe(
      'trash-outline',
    );

    remove.click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith('delete', 'chosen');
    archive.click();
    expect(dismiss).toHaveBeenCalledWith('archive', 'chosen');
  });

  it('takes its own title and text with the name of what is deleted', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      TOOL_TITLE_OTHER: '{{name}} löschen?',
      TOOL_TEXT_OTHER: 'Es steht in {{count}} Brühungen; {{seconds}} s.',
      TOOL_DELETE_OTHER: 'Aus {{count}} Brühungen entfernen',
    });
    translate.use('de');
    const fixture = TestBed.createComponent(DeleteSheetComponent);
    fixture.componentRef.setInput('brews', 1270);
    fixture.componentRef.setInput('deletePlural', 'TOOL_DELETE');
    fixture.componentRef.setInput('titlePlural', 'TOOL_TITLE');
    fixture.componentRef.setInput('textPlural', 'TOOL_TEXT');
    fixture.componentRef.setInput('params', { name: 'Paper', seconds: 8 });
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1').textContent.trim()).toBe(
      'Paper löschen?',
    );
    expect(element.querySelector('p').textContent).toBe(
      'Es steht in 1270 Brühungen; 8 s.',
    );
    expect(element.querySelectorAll('ion-button')[1].textContent.trim()).toBe(
      'Aus 1270 Brühungen entfernen',
    );
  });

  it('shows a text translated beforehand instead of its plural text', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DeleteSheetComponent);
    fixture.componentRef.setInput('brews', 3);
    fixture.componentRef.setInput('deletePlural', 'TOOL_DELETE');
    fixture.componentRef.setInput(
      'text',
      '9 Röstbohnen (aus 7 Röstungen) und 28 Brühungen werden mit gelöscht.',
    );
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('p').textContent).toBe(
      '9 Röstbohnen (aus 7 Röstungen) und 28 Brühungen werden mit gelöscht.',
    );
  });

  it('offers "Cancel" as its last answer only where asked, which closes without one', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DeleteSheetComponent);
    fixture.componentRef.setInput('brews', 2);
    fixture.componentRef.setInput('deletePlural', 'VESSEL_DELETE');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('ion-button.cancel')).toBeNull();

    fixture.componentRef.setInput('cancel', true);
    fixture.detectChanges();
    // In ink, not in the red of "Delete": no second danger.
    const styles = (
      DeleteSheetComponent as unknown as { ɵcmp: { styles: string[] } }
    ).ɵcmp.styles.join('');
    expect(styles).toMatch(
      /\.answers[^{]*ion-button\.cancel[^{]*\{\s*--(%NS%)?color:\s*var\(--(%NS%)?bq-text-primary\)/,
    );
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    (modal as unknown as { dismiss: typeof dismiss }).dismiss = dismiss;
    modal.appendChild(element);
    const buttons = [...element.querySelectorAll<HTMLElement>('ion-button')];

    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'DELETE_SHEET_ARCHIVE',
      'VESSEL_DELETE_OTHER',
      'CANCEL',
    ]);
    buttons[2].click();
    await fixture.whenStable();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('offers no archiving for an entry in the archive, but "Cancel"', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DeleteSheetComponent);
    fixture.componentRef.setInput('brews', 2);
    fixture.componentRef.setInput('deletePlural', 'WATER_DELETE');
    fixture.componentRef.setInput('archived', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      [...element.querySelectorAll<HTMLElement>('ion-button')].map((button) =>
        button.textContent.trim(),
      ),
    ).toEqual(['WATER_DELETE_OTHER', 'CANCEL']);
  });

  it('opens on a phone with a grip that takes no focus', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const created: ModalOptions[] = [];
    const modals = {
      create: (options: ModalOptions) => {
        created.push(options);
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({ role: 'cancel' }),
        });
      },
    } as unknown as ModalController;

    const answer = await DeleteSheetComponent.ask(
      modals,
      TestBed.inject(TranslateService),
      false,
      { brews: 1, deletePlural: 'WATER_DELETE' },
    );

    expect(answer).toBeUndefined();
    expect(created[0].breakpoints).toEqual([0, 1]);
    expect(created[0].handleBehavior).toBe('none');
  });
});
