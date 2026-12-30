import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { NoticeSheetComponent } from '../notice-sheet.component';

describe('NoticeSheetComponent', () => {
  let fixture: ComponentFixture<NoticeSheetComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [NoticeSheetComponent],
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    fixture = TestBed.createComponent(NoticeSheetComponent);
    fixture.componentRef.setInput('title', 'No access to camera and photos');
    fixture.componentRef.setInput('text', 'Allow it in the settings.');
  });

  afterEach(() => fixture.destroy());

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;

  it('shows the title, the sentence and Ok, and focuses the title', async () => {
    document.body.append(page());
    fixture.autoDetectChanges();
    await fixture.whenStable();
    await new Promise((done) => requestAnimationFrame(done));

    const title = page().querySelector('app-sheet-head h1');
    expect(title?.textContent?.trim()).toBe('No access to camera and photos');
    expect(page().querySelector('p')?.textContent?.trim()).toBe(
      'Allow it in the settings.',
    );
    expect(page().querySelector('ion-button')?.textContent?.trim()).toBe('Ok');
    expect(document.activeElement).toBe(title);
    // At normal text the sentence fits and is no stop of the keys.
    expect(page().querySelector('p')?.hasAttribute('tabindex')).toBe(false);
    page().remove();
  });

  it('lets the keys reach the sentence at large text, where it may scroll', async () => {
    page().style.fontSize = '32px';
    document.body.append(page());
    fixture.autoDetectChanges();
    await fixture.whenStable();
    await new Promise((done) => requestAnimationFrame(done));
    await fixture.whenStable();

    const sentence = page().querySelector('p');
    expect(sentence?.getAttribute('tabindex')).toBe('0');
    expect(sentence?.getAttribute('role')).toBe('region');
    expect(sentence?.getAttribute('aria-label')).toBe(
      'No access to camera and photos',
    );
    page().remove();
  });

  it('closes with Ok', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const modal = document.createElement('ion-modal');
    Object.assign(modal, { dismiss });
    modal.append(page());
    await fixture.whenStable();

    page().querySelector<HTMLElement>('ion-button')?.click();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('opens as an alert dialog named after its title', async () => {
    const created: ModalOptions[] = [];
    const controller = {
      create: (options: ModalOptions) => {
        created.push(options);
        return Promise.resolve({
          present: () => Promise.resolve(),
          onWillDismiss: () => Promise.resolve({ role: 'cancel' }),
        });
      },
    } as unknown as ModalController;

    await NoticeSheetComponent.show(controller, false, 'Title', 'Text');

    expect(created[0].component).toBe(NoticeSheetComponent);
    expect(created[0].componentProps).toEqual({ title: 'Title', text: 'Text' });
    expect(created[0].htmlAttributes).toEqual({
      'aria-label': 'Title',
      role: 'alertdialog',
    });
  });
});
