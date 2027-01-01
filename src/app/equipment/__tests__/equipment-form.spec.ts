import {
  ChangeDetectionStrategy,
  Component,
  output,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  AlertController,
  IonModalToken,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UIAlert } from '../../../services/uiAlert';
import { UIImage } from '../../../services/uiImage';
import { AskedQuestions } from '../../../test-utils/asked-questions';
import { injectEquipmentForm, openFormModal } from '../equipment-form';

@Component({
  selector: 'app-test-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class TestFormComponent {
  public static readonly COMPONENT_ID = 'test-form';
  public readonly closed = output<boolean>();
  public readonly start = signal({ name: 'Mug', weight: '' });
  public readonly draft = signal({ name: 'Mug', weight: '' });
  public readonly photos = signal<object>({ attachments: [] });
  public readonly form = injectEquipmentForm({
    initial: () => this.start(),
    current: () => this.draft(),
    closed: this.closed,
    photos: () => this.photos(),
  });
}

describe('injectEquipmentForm', () => {
  let dismiss: jasmine.Spy | undefined;
  let deleteAddedPhotos: jasmine.Spy;
  let asked: AskedQuestions;

  function create(): { form: TestFormComponent; closed: jasmine.Spy } {
    const fixture = TestBed.createComponent(TestFormComponent);
    const closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    return { form: fixture.componentInstance, closed };
  }

  beforeEach(() => {
    dismiss = undefined;
    deleteAddedPhotos = jasmine.createSpy('deleteAddedPhotos').and.resolveTo();
    asked = new AskedQuestions();
    TestBed.configureTestingModule({
      providers: [
        { provide: UIImage, useValue: { deleteAddedPhotos } },
        { provide: UIAlert, useValue: {} },
        { provide: ModalController, useValue: asked },
        provideTranslateService(),
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
            },
          },
        },
        { provide: AlertController, useValue: {} },
        {
          provide: IonModalToken,
          useFactory: () =>
            dismiss
              ? {
                  dismiss,
                  addEventListener: () => undefined,
                  removeEventListener: () => undefined,
                }
              : null,
        },
      ],
    });
  });

  it('closes its modal with "saved" and says closed', async () => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const { form, closed } = create();

    await form.form.leave(true, 'v1');

    expect(form.form.headingLevel).toBe(1);
    // "Save" shows a tick while the modal closes.
    expect(form.form.saved()).toBeTrue();
    expect(dismiss).toHaveBeenCalledOnceWith('v1', 'saved');
    expect(closed).toHaveBeenCalledOnceWith(true);
  });

  it('only says closed beside the list', async () => {
    const { form, closed } = create();

    await form.form.leave(true);

    expect(form.form.hostModal).toBeNull();
    expect(form.form.saved()).toBeFalse();
    expect(form.form.headingLevel).toBe(2);
    expect(closed).toHaveBeenCalledOnceWith(true);
  });

  it('sees no change while the values are those it started from', async () => {
    const { form, closed } = create();
    form.draft.set({ name: 'Mug', weight: '' });

    expect(await form.form.guard.confirmLeave()).toBeTrue();
    await form.form.guard.confirmDismiss();

    expect(asked.title).toBeUndefined();
    expect(closed).toHaveBeenCalledOnceWith(false);
  });

  it('asks before closing with a changed value and closes with "closed"', async () => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const { form, closed } = create();
    form.draft.set({ name: 'Cup', weight: '' });

    void form.form.guard.confirmDismiss();
    await Promise.resolve();
    expect(asked.title).toBe('FORM_DISCARD_TITLE');
    await asked.close();
    expect(dismiss).not.toHaveBeenCalled();

    void form.form.guard.confirmDismiss();
    await Promise.resolve();
    await asked.answer('FORM_DISCARD_YES');
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'closed');
    expect(closed).toHaveBeenCalledOnceWith(false);
  });

  it('compares with the start of another entry once it takes one', async () => {
    const { form } = create();
    form.draft.set({ name: 'Cup', weight: '' });
    form.start.set({ name: 'Cup', weight: '' });

    expect(await form.form.guard.confirmLeave()).toBeTrue();
    expect(asked.title).toBeUndefined();
  });

  it('runs one save at a time and is neither closed nor left meanwhile', async () => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const { form, closed } = create();
    form.draft.set({ name: 'Cup', weight: '' });
    let end!: () => void;
    const write = jasmine
      .createSpy('write')
      .and.callFake(() => new Promise<void>((resolve) => (end = resolve)));

    const first = form.form.run(write);
    const second = form.form.run(write);
    await second;

    expect(write).toHaveBeenCalledTimes(1);
    expect(form.form.saving()).toBeTrue();
    expect(await form.form.guard.confirmLeave()).toBeFalse();
    await form.form.guard.confirmDismiss();
    expect(asked.title).toBeUndefined();
    expect(dismiss).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
    expect(deleteAddedPhotos).not.toHaveBeenCalled();

    end();
    await first;
    expect(form.form.saving()).toBeFalse();
  });

  it('takes the next save once one has failed', async () => {
    const { form } = create();

    await expectAsync(
      form.form.run(() => Promise.reject(new Error('not saved'))),
    ).toBeRejectedWithError('not saved');

    expect(form.form.saving()).toBeFalse();
    const write = jasmine.createSpy('write').and.resolveTo();
    await form.form.run(write);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('gives up the photos added to an entry once it goes away or is replaced', () => {
    const fixture = TestBed.createComponent(TestFormComponent);
    fixture.detectChanges();
    TestBed.tick();
    const first = fixture.componentInstance.photos();

    expect(deleteAddedPhotos).not.toHaveBeenCalled();

    fixture.componentInstance.photos.set({ attachments: [] });
    TestBed.tick();
    expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(first);

    const second = fixture.componentInstance.photos();
    fixture.destroy();
    expect(deleteAddedPhotos).toHaveBeenCalledTimes(2);
    expect(deleteAddedPhotos).toHaveBeenCalledWith(second);
  });
});

describe('openFormModal', () => {
  it('opens the form as a modal and resolves what it closed with', async () => {
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () => Promise.resolve({ data: 'v1', role: 'saved' }),
    };
    const create = jasmine.createSpy('create').and.resolveTo(modal);
    const controller = { create } as unknown as ModalController;

    expect(
      await openFormModal(controller, TestFormComponent, { name: 'Mug' }),
    ).toEqual({ data: 'v1', role: 'saved' });
    expect(create).toHaveBeenCalledOnceWith({
      component: TestFormComponent,
      id: 'test-form',
      componentProps: { name: 'Mug' },
    });
    expect(modal.present).toHaveBeenCalledTimes(1);
  });
});
