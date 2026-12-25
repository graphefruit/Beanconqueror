import { Component, ComponentRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import type { BrewNewPage } from '../../app/brew/brew-form/brew-new.page';
import { NewBrewForm } from '../new-brew-form';

/** A form with a part that is still to come. */
@Component({ template: `<div [attr.aria-busy]="isBusy()"></div>` })
class FormComponent {
  public readonly isBusy = signal(true);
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

  it('is what can be tapped, as nothing lies over it yet', () => {
    expect(form.front()).toBe(page.nativeElement as HTMLElement);
    expect(form.liveViewOpen()).toBeFalse();
  });

  it('fails a spec that asks for more than there is of the form', () => {
    expect(() => form.press()).toThrowError(
      'The new form of a brew does not have this yet',
    );
  });
});
