import {
  Component,
  ComponentRef,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonModalToken } from '@ionic/angular';

import { BrewEntryState } from '../../app/brew/brew-form/brew-entry-state';
import { BrewFormSave } from '../../app/brew/brew-form/brew-form-save';
import { BREW_SESSION } from '../../app/brew/brew-form/brew-form-session';
import type { BrewNewPage } from '../../app/brew/brew-form/brew-new.page';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { BrewingSession } from '../brewing-session';
import { NewBrewForm } from '../new-brew-form';

const BREW = { grind_size: '14' };
/** How often the form was told to save it. */
let saves: number;

/** A form with a part that is still to come, a bar that works its session, and a live view. */
@Component({
  template: `
    <div [attr.aria-busy]="isBusy()"></div>
    <app-live-view [hidden]="!isLive()" />
    <app-brew-bar>
      <div [attr.data-phase]="session.state().phase">
        @switch (session.state().phase) {
          @case ('before') {
            <button data-action="start" (click)="session.press('start')">
              Start
            </button>
          }
          @case ('running') {
            <button data-action="finish" (click)="session.press('finish')">
              Done
            </button>
          }
          @default {
            <button data-action="save" (click)="saving.save()">Save</button>
          }
        }
      </div>
    </app-brew-bar>
  `,
  providers: [
    { provide: BrewEntryState, useValue: { asBrew: () => BREW } },
    { provide: BREW_SESSION, useFactory: () => new BrewingSession() },
    {
      provide: BrewFormSave,
      useFactory: () => ({ save: () => Promise.resolve(++saves > 0) }),
    },
    { provide: IonModalToken, useFactory: () => new EventTarget() },
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class FormComponent {
  protected readonly session = inject(BREW_SESSION) as BrewingSession;
  protected readonly saving = inject(BrewFormSave);
  public readonly isBusy = signal(true);
  public readonly isLive = signal(false);
}

describe('NewBrewForm', () => {
  let page: ComponentFixture<FormComponent>;
  let form: NewBrewForm;
  let session: BrewingSession;

  beforeEach(async () => {
    saves = 0;
    page = TestBed.createComponent(FormComponent);
    form = new NewBrewForm(
      page.componentRef as ComponentRef<unknown> as ComponentRef<BrewNewPage>,
    );
    session = page.debugElement.injector.get(BREW_SESSION) as BrewingSession;
    await page.whenStable();
  });

  afterEach(() => session.dispose());

  it('has filled itself in once no part of it is busy', async () => {
    expect(form.filled()).toBeFalse();

    page.componentInstance.isBusy.set(false);
    await page.whenStable();

    expect(form.filled()).toBeTrue();
  });

  it('gives the brew as it would be stored now', () => {
    expect(form.brew() as object).toBe(BREW);
  });

  it('is started with its bar', async () => {
    expect(form.runs()).toBeFalse();

    form.press('start');
    await page.whenStable();

    expect(form.runs()).toBeTrue();
    expect(() => form.press('start')).toThrowError();
  });

  it('has the curve that a scale records, and begins another brew without it', async () => {
    const flow = new BrewFlow();

    form.record(flow);
    expect(session.shotSoFar()?.flow).toBe(flow);
    await page.whenStable();
    form.press('start');

    expect(session.pressed).toEqual(['reset', 'start']);
  });

  it('is saved with its key, once a brew that runs is ended', async () => {
    form.press('start');
    await page.whenStable();

    await form.save();

    expect(session.pressed).toEqual(['start', 'finish']);
    expect(saves).toBe(1);
  });

  it('is what can be tapped, with the live view that lies in it', async () => {
    expect(form.front()).toBe(page.nativeElement as HTMLElement);
    expect(form.liveViewOpen()).toBeFalse();

    page.componentInstance.isLive.set(true);
    await page.whenStable();

    expect(form.liveViewOpen()).toBeTrue();
  });

  it('fails a spec that asks for more than there is of the form', () => {
    expect(() => form.press('reset')).toThrowError(
      'The new form of a brew does not have this yet',
    );
    expect(() => form.madeAt()).toThrowError();
  });
});
