import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DeviceRowComponent } from '../device-row.component';

@Component({
  imports: [DeviceRowComponent],
  template: `<app-device-row
    name="Sanremo YOU"
    role="Maschine"
    [state]="state()"
    [warn]="warn()"
    [action]="action()"
    actionName="Einschalten, Sanremo YOU"
    (act)="acted = acted + 1"
  />`,
})
class HostComponent {
  public readonly state = signal('Standby');
  public readonly warn = signal(false);
  public readonly action = signal('Einschalten');
  public acted = 0;
}

function setup() {
  TestBed.configureTestingModule({ imports: [HostComponent] });
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, element };
}

describe('DeviceRowComponent', () => {
  it('says name, role and state as one text and hides the parts', () => {
    const { element } = setup();

    expect(element.querySelector('.visually-hidden')?.textContent).toBe(
      'Sanremo YOU, Maschine, Standby',
    );
    expect(element.querySelector('.name')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(
      element.querySelector('.state')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('Maschine · Standby');
  });

  it('has one button at the end with the device in its name', () => {
    const { fixture, element } = setup();
    const button = element.querySelector<HTMLButtonElement>('button.act');

    expect(button?.textContent?.trim()).toBe('Einschalten');
    expect(button?.getAttribute('aria-label')).toBe('Einschalten, Sanremo YOU');
    button?.click();
    expect(fixture.componentInstance.acted).toBe(1);

    fixture.componentInstance.action.set('');
    fixture.detectChanges();
    expect(element.querySelector('button')).toBeNull();
  });

  it('marks a problem with the warning symbol beside the state', () => {
    const { fixture, element } = setup();
    expect(element.querySelector('.warn')).toBeNull();

    fixture.componentInstance.state.set('nicht erreichbar');
    fixture.componentInstance.warn.set(true);
    fixture.detectChanges();

    expect(element.querySelector('.warn')?.textContent?.trim()).toBe(
      'nicht erreichbar',
    );
    expect(element.querySelector('.warn ion-icon')).not.toBeNull();
  });
});
