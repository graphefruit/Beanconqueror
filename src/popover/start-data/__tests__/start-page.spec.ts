import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { StartDataPageComponent } from '../start-data-page.component';
import { START_PAGE_ID, StartPage } from '../start-page';

describe('StartPage', () => {
  let create: jasmine.Spy;
  let modal: {
    present: jasmine.Spy;
    dismiss: jasmine.Spy;
  };
  let page: StartPage;

  beforeEach(() => {
    modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
    page = TestBed.inject(StartPage);
  });

  it('opens the page with the first view and changes only the view after it', async () => {
    await page.show({ kind: 'unreadable', way: 'choose' });
    await page.show({
      kind: 'running',
      steps: ['replace'],
      current: 'replace',
    });

    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: StartDataPageComponent,
        id: START_PAGE_ID,
        componentProps: { flow: page },
        backdropDismiss: false,
      }),
    );
    expect(modal.present).toHaveBeenCalledTimes(1);
    expect(page.view()).toEqual({
      kind: 'running',
      steps: ['replace'],
      current: 'replace',
    });
  });

  it('can only be closed by the start', async () => {
    await page.show({ kind: 'unreadable', way: 'choose' });
    const { canDismiss } = create.calls.mostRecent().args[0] as {
      canDismiss: (_data: unknown, _role?: string) => Promise<boolean>;
    };

    expect(await canDismiss(undefined, 'backdrop')).toBeFalse();
    expect(await canDismiss(undefined, undefined)).toBeFalse();
    expect(await canDismiss(undefined, 'start')).toBeTrue();
  });

  it('resolves the next answer the page gives, once', async () => {
    const answer = page.answer();
    page.give('choose');
    // No one waits for this one.
    page.give('next');

    expect(await answer).toBe('choose');
  });

  it('closes the page and opens a new one with the next view', async () => {
    await page.show({ kind: 'unreadable', way: 'choose' });
    await page.close();

    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'start');
    expect(page.view()).toBeUndefined();

    await page.show({ kind: 'unreadable', way: 'choose' });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('does not reject when the page cannot be closed', async () => {
    modal.dismiss.and.rejectWith(new Error('gone'));
    await page.show({ kind: 'unreadable', way: 'choose' });

    await expectAsync(page.close()).toBeResolved();
    expect(page.view()).toBeUndefined();
  });

  it('closes nothing when no page is open', async () => {
    await expectAsync(page.close()).toBeResolved();
    expect(modal.dismiss).not.toHaveBeenCalled();
  });
});
