import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { MachineProblemComponent } from '../machine-problem.component';

describe('MachineProblemComponent', () => {
  let sheet: Element;
  let field: HTMLInputElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    // Only named like the modal: that of Ionic shows its content once presented.
    sheet = document.createElementNS(null, 'ion-modal');
    field = document.createElement('input');
    field.style.visibility = 'visible';
    sheet.append(field);
    document.body.append(sheet);
  });

  afterEach(() => sheet.remove());

  async function show(within: Element): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(MachineProblemComponent);
    const element = fixture.nativeElement as HTMLElement;
    within.append(element);
    fixture.componentRef.setInput('title', 'Not reachable');
    await fixture.whenStable();
    return element.querySelector('h3');
  }

  it('takes the focus to its heading, on the page and in a sheet', async () => {
    const onPage = await show(document.body);
    expect(document.activeElement).toBe(onPage);
    field.focus();
    const inSheet = await show(sheet);
    expect(document.activeElement).toBe(inSheet);
  });

  it('leaves the focus in a sheet that is open over it', async () => {
    field.focus();
    expect(document.activeElement).toBe(field);
    await show(document.body);
    expect(document.activeElement).toBe(field);
  });
});
