import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HeadTypingDirective } from '../head-typing.directive';

@Component({
  imports: [HeadTypingDirective],
  template: `<div appHeadTyping>
    <textarea></textarea><input /><button type="button">Save</button>
  </div>`,
})
class HostComponent {
  public readonly words = viewChild.required(HeadTypingDirective);
}

describe('HeadTypingDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  const send = (selector: string, type: string) =>
    (fixture.nativeElement as HTMLElement)
      .querySelector(selector)
      .dispatchEvent(new Event(type, { bubbles: true }));
  const typing = () => fixture.componentInstance.words().typing();
  const released = async () => {
    window.dispatchEvent(new Event('pointerup'));
    await new Promise((resolve) => setTimeout(resolve));
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('tells of typing in a field of words only', () => {
    expect(typing()).toBeFalse();
    send('input', 'focusin');
    expect(typing()).toBeFalse();
    send('textarea', 'focusin');
    expect(typing()).toBeTrue();
    send('textarea', 'focusout');
    expect(typing()).toBeFalse();
  });

  it('holds until the finger that leaves the field is up again', async () => {
    send('textarea', 'focusin');
    expect(typing()).toBeTrue();
    send('button', 'pointerdown');
    send('textarea', 'focusout');
    expect(typing()).toBeTrue();

    await released();
    expect(typing()).toBeFalse();

    // A tap without typing before it changes nothing.
    send('button', 'pointerdown');
    expect(typing()).toBeFalse();
    await released();
    expect(typing()).toBeFalse();
  });
});
