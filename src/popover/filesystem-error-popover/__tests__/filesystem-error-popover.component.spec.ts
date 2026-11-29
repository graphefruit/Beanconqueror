import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { LogTextComponent } from '../../../app/info/log/log-text/log-text.component';
import { FilesystemErrorPopoverComponent } from '../filesystem-error-popover.component';

describe('FilesystemErrorPopoverComponent', () => {
  it('opens the log to copy it, and waits until it is closed', async () => {
    let closeLog: () => void = () => undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: () => new Promise<void>((resolve) => (closeLog = resolve)),
    };
    const create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
    const fixture = TestBed.createComponent(FilesystemErrorPopoverComponent);
    await fixture.whenStable();

    let closed = false;
    const copying = fixture.componentInstance
      .copyLogfiles()
      .then(() => (closed = true));
    await new Promise((resolve) => setTimeout(resolve));

    expect(create).toHaveBeenCalledOnceWith({ component: LogTextComponent });
    expect(modal.present).toHaveBeenCalled();
    expect(closed).toBeFalse();
    closeLog();
    await copying;
    expect(closed).toBeTrue();
  });

  it('names the dialog by its heading', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: {} }],
    });
    const fixture = TestBed.createComponent(FilesystemErrorPopoverComponent);
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent,
    ).toContain('ERROR');
  });
});
