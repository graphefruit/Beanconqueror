import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';

import { PreventCharacterDirective } from '../prevent-character.directive';

/** A number field of a form, here a native field in place of ion-input. */
@Component({
  imports: [FormsModule, PreventCharacterDirective],
  template: `<input [(ngModel)]="value" prevent-characters />`,
})
class HostComponent {
  public value: unknown = 0;
}

describe('PreventCharacterDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let field: HTMLInputElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    field = (fixture.nativeElement as HTMLElement).querySelector('input');
  });

  /** Types `text` into the field and leaves it, as ion-input reports it. */
  async function typeAndLeave(text: string): Promise<void> {
    field.value = text;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new CustomEvent('ionBlur'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('reads a decimal comma as a point when the field is left', async () => {
    await typeAndLeave('15,5');

    expect(field.value).toBe('15.5');
    expect(fixture.componentInstance.value).toBe(15.5);
  });

  it('keeps a decimal point', async () => {
    await typeAndLeave('16.25');

    expect(field.value).toBe('16.25');
    expect(fixture.componentInstance.value).toBe(16.25);
  });

  it('cuts off text after the number', async () => {
    await typeAndLeave('17g');

    expect(field.value).toBe('17');
    expect(fixture.componentInstance.value).toBe(17);
  });

  it('empties a field that holds text only', async () => {
    await typeAndLeave('abc');

    expect(field.value).toBe('');
    expect(fixture.componentInstance.value).toBe('');
  });

  it('reads a number that starts with a comma', async () => {
    await typeAndLeave(',5');
    expect(field.value).toBe('0.5');
    expect(fixture.componentInstance.value).toBe(0.5);

    await typeAndLeave('0,5');
    expect(field.value).toBe('0.5');
    expect(fixture.componentInstance.value).toBe(0.5);
  });

  it('reads the English grouping when the field is left', async () => {
    await typeAndLeave('1,234.5');

    expect(field.value).toBe('1234.5');
    expect(fixture.componentInstance.value).toBe(1234.5);
  });

  it('turns an empty field into 0', async () => {
    await typeAndLeave('');

    expect(field.value).toBe('0');
    expect(fixture.componentInstance.value).toBe(0);
  });

  describe('with the app in German', () => {
    beforeEach(async () => {
      document.documentElement.lang = 'de';
      fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.value = 36.5;
      fixture.detectChanges();
      await fixture.whenStable();
      field = (fixture.nativeElement as HTMLElement).querySelector('input');
    });

    afterEach(() => {
      document.documentElement.lang = '';
    });

    it('shows a stored number with a decimal comma', () => {
      expect(field.value).toBe('36,5');
    });

    it('stores a typed comma as a point already while typing', () => {
      field.value = '37,5';
      field.dispatchEvent(new Event('input'));

      expect(fixture.componentInstance.value).toBe('37.5');
    });

    it('reads the German grouping while typing and when the field is left', async () => {
      field.value = '1.234,5';
      field.dispatchEvent(new Event('input'));
      expect(fixture.componentInstance.value).toBe('1234.5');

      await typeAndLeave('1.234,5');
      expect(field.value).toBe('1234,5');
      expect(fixture.componentInstance.value).toBe(1234.5);
    });

    it('keeps a decimal comma before three digits when the field is left', async () => {
      await typeAndLeave('1,234');

      expect(field.value).toBe('1,234');
      expect(fixture.componentInstance.value).toBe(1.234);
    });

    it('empties a field whose signs fit no German number', async () => {
      await typeAndLeave('1,234.5');

      expect(field.value).toBe('');
      expect(fixture.componentInstance.value).toBe('');
    });

    it('shows the number with a comma again when the field is left', async () => {
      await typeAndLeave('15.5');

      expect(field.value).toBe('15,5');
      expect(fixture.componentInstance.value).toBe(15.5);
    });
  });
});
