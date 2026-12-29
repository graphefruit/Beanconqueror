import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  input,
  NO_ERRORS_SCHEMA,
  output,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import type { BrewEvent, Shot } from '../../../../brew-session/brew-session';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewAddComponent } from '../brew-add.component';
import { brewAddStubs, stub } from './brew-add-stubs';

/** The brew form as far as its parent sees it here. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the selector of the real form
  selector: 'brew-brewing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  providers: [
    {
      provide: BrewBrewingComponent,
      useExisting: forwardRef(() => BrewingStubComponent),
    },
  ],
})
class BrewingStubComponent {
  public readonly savesItself = input(false);
  public readonly makesRoom = output<void>();
  public readonly events$ = new Subject<BrewEvent>();
  public readonly session = () => this;
  public readonly staysInForm = jasmine.createSpy('staysInForm');
  public readonly barButtons = () => ({
    phase: 'done',
    side: [],
    main: 'save',
  });
  public readonly barClock = () => '0:24';
  public readonly barIgnored = () => false;
  public readonly preparationDeviceSection = () => undefined;
}

const STOPPED: BrewEvent = { kind: 'stopped', shot: {} as Shot };

/** Two new brews open at the same time, e.g. one still closing. When the countdown ends is in the spec of AutomaticSave. */
describe('BrewAddComponent saving automatically', () => {
  let forms: ComponentFixture<BrewAddComponent>[];
  let settings: Settings;
  let showAutomaticSaveTimer: jasmine.Spy;
  let dismiss: jasmine.Spy;
  /** How the toast closes: what was tapped, nothing when its time ran out. */
  let close: (role?: string) => void;
  let end: AbortSignal;
  let finish: jasmine.Spy[];

  beforeEach(async () => {
    settings = new Settings();
    settings.brew_save_automatic_active = true;
    settings.brew_save_automatic_active_delay = 4;
    dismiss = jasmine.createSpy('dismiss').and.resolveTo();
    showAutomaticSaveTimer = jasmine
      .createSpy('showAutomaticSaveTimer')
      .and.callFake((_seconds: number, ends: AbortSignal) => {
        end = ends;
        return new Promise((resolve) => (close = resolve));
      });
    TestBed.overrideComponent(BrewAddComponent, {
      set: {
        imports: [BrewingStubComponent, TranslatePipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.configureTestingModule({
      providers: [
        ...brewAddStubs(),
        provideTranslateService(),
        provideZonelessChangeDetection(),
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(UIToast, { showAutomaticSaveTimer }),
        stub(ModalController, { dismiss }),
      ],
    });
    forms = [0, 1].map(() => TestBed.createComponent(BrewAddComponent));
    // The form is built a frame after its head.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    await Promise.all(forms.map((form) => form.whenStable()));
    finish = forms.map((form) =>
      spyOn(form.componentInstance, 'finish').and.resolveTo(),
    );
  });

  const brewing = () =>
    forms[0].debugElement.query(By.directive(BrewingStubComponent))
      .componentInstance as BrewingStubComponent;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('saves the brew whose countdown has run out, not the one of another form', async () => {
    expect(brewing().savesItself()).toBeTrue();
    brewing().events$.next(STOPPED);
    expect(showAutomaticSaveTimer).toHaveBeenCalledOnceWith(4, end);
    close();
    await settle();

    expect(finish[0]).toHaveBeenCalledOnceWith(true);
    expect(finish[1]).not.toHaveBeenCalled();
  });

  it('closes the live views over the form before it saves, and waits for none', async () => {
    dismiss.and.returnValue(new Promise(() => undefined));
    brewing().events$.next(STOPPED);
    close();
    await settle();

    expect(dismiss.calls.allArgs().map(([, , id]) => id as string)).toEqual([
      'brew-flow',
      'brew-maximize-controls',
    ]);
    expect(dismiss).toHaveBeenCalledBefore(finish[0]);
  });

  it('leaves no error behind when no live view is open', async () => {
    dismiss.and.rejectWith(new Error('overlay does not exist'));
    await jasmine.spyOnGlobalErrorsAsync(async (reported) => {
      brewing().events$.next(STOPPED);
      close();
      await settle();
      // The browser reports a rejection nobody caught with the next task.
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(reported).not.toHaveBeenCalled();
    });
    expect(finish[0]).toHaveBeenCalledTimes(1);
  });

  it('leaves the brew in its form where somebody cancels', async () => {
    brewing().events$.next(STOPPED);
    close('cancel');
    await settle();

    expect(finish[0]).not.toHaveBeenCalled();
    expect(brewing().staysInForm).toHaveBeenCalledTimes(1);
  });

  it('counts nothing down when saving automatically is turned off', () => {
    settings.brew_save_automatic_active = false;
    brewing().events$.next(STOPPED);
    expect(showAutomaticSaveTimer).not.toHaveBeenCalled();
  });

  for (const [when, leave] of [
    ['a shot is imported', () => brewing().makesRoom.emit()],
    ['the form is gone', () => forms[0].destroy()],
  ] as const) {
    it(`ends when ${when}`, () => {
      brewing().events$.next(STOPPED);
      leave();
      expect(end.aborted).toBeTrue();
    });
  }
});
