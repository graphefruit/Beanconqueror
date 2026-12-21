import {
  booleanAttribute,
  Component,
  input,
  output,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { DataBackupComponent } from '../../../app/profile/data/data-backup.component';
import en from '../../../assets/i18n/en.json';
import { LoadBackupSheetComponent } from '../load-backup-sheet.component';

/** Stands in for the ways to restore, which have tests of their own. */
@Component({ selector: 'app-data-backup', template: '' })
class RestoreStubComponent {
  public readonly restoreOnly = input(false, { transform: booleanAttribute });
  public readonly imported = output<void>();
}

describe('LoadBackupSheetComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LoadBackupSheetComponent],
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
    });
    TestBed.overrideComponent(LoadBackupSheetComponent, {
      remove: { imports: [DataBackupComponent] },
      add: { imports: [RestoreStubComponent] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function shown() {
    const modal = document.createElement('ion-modal');
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    Object.assign(modal, { dismiss });
    document.body.appendChild(modal);
    const fixture = TestBed.createComponent(LoadBackupSheetComponent);
    modal.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const restore = fixture.debugElement.children
      .map((child) => child.query((each) => each.name === 'app-data-backup'))
      .find(Boolean)?.componentInstance as RestoreStubComponent;
    return { modal, dismiss, element, restore };
  }

  afterEach(() => document.querySelector('ion-modal')?.remove());

  it('shows the ways to restore only, under its title', async () => {
    const { element, restore } = await shown();

    expect(element.querySelector('h1')?.textContent.trim()).toBe(
      en.WELCOME.LOAD_BACKUP,
    );
    expect(restore.restoreOnly()).toBeTrue();
  });

  it('closes as loaded once a backup replaced the data', async () => {
    const { dismiss, restore } = await shown();

    restore.imported.emit();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'loaded');
  });

  it('closes as cancelled with ✕', async () => {
    const { dismiss, element } = await shown();

    element.querySelector<HTMLElement>('app-sheet-head button')?.click();

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('tells the welcome whether a backup was loaded', async () => {
    for (const [role, loaded] of [
      ['loaded', true],
      ['cancel', false],
      ['backdrop', false],
    ] as const) {
      const modal = {
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ role }),
      };
      const create = jasmine.createSpy('create').and.resolveTo(modal);

      expect(
        await LoadBackupSheetComponent.open(
          { create } as unknown as ModalController,
          false,
        ),
      )
        .withContext(role)
        .toBe(loaded);
      expect(create).toHaveBeenCalledWith(
        jasmine.objectContaining({ component: LoadBackupSheetComponent }),
      );
    }
  });
});
