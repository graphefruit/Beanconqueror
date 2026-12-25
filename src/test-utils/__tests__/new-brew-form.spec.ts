import {
  Component,
  ComponentRef,
  CUSTOM_ELEMENTS_SCHEMA,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BrewEntryState } from '../../app/brew/brew-form/brew-entry-state';
import type { BrewNewPage } from '../../app/brew/brew-form/brew-new.page';
import { NewBrewForm } from '../new-brew-form';

const BREW = { grind_size: '14' };

/** A form with a part that is still to come, a bar and a live view. */
@Component({
  template: `
    <div [attr.aria-busy]="isBusy()"></div>
    <app-live-view [hidden]="!isLive()" />
    <app-brew-bar>
      <div [attr.data-phase]="phase()">
        <button data-action="start" (click)="phase.set('running')">
          Start
        </button>
      </div>
    </app-brew-bar>
  `,
  providers: [{ provide: BrewEntryState, useValue: { asBrew: () => BREW } }],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class FormComponent {
  public readonly isBusy = signal(true);
  public readonly isLive = signal(false);
  public readonly phase = signal('before');
}

describe('NewBrewForm', () => {
  let page: ComponentFixture<FormComponent>;
  let form: NewBrewForm;

  beforeEach(async () => {
    page = TestBed.createComponent(FormComponent);
    form = new NewBrewForm(
      page.componentRef as ComponentRef<unknown> as ComponentRef<BrewNewPage>,
    );
    await page.whenStable();
  });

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
    expect(() => form.press('finish')).toThrowError();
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
