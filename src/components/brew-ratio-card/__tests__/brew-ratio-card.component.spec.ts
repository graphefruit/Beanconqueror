import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { BrewRatioCardComponent } from '../brew-ratio-card.component';

describe('BrewRatioCardComponent', () => {
  let fixture: ComponentFixture<BrewRatioCardComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(BrewRatioCardComponent);
  });

  const shown = (): string =>
    (fixture.nativeElement as HTMLElement)
      .querySelector('ion-card-header')
      .textContent.trim();

  function fields(): HTMLIonInputElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-input'),
    ];
  }

  async function type(field: HTMLIonInputElement, value: string) {
    field.value = value;
    field.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value }, bubbles: true }),
    );
    await fixture.whenStable();
  }

  it('shows an unknown ratio until both weights are known', async () => {
    await fixture.whenStable();
    expect(shown()).toBe('1 / ?');
  });

  it('starts with the weights of the brew', async () => {
    fixture.componentRef.setInput('groundCoffee', 18);
    fixture.componentRef.setInput('water', 250);
    await fixture.whenStable();
    expect(shown()).toBe('1 / 13.89');
  });

  it('ignores weights of the brew that are not above 0', async () => {
    fixture.componentRef.setInput('groundCoffee', -1);
    fixture.componentRef.setInput('water', 250);
    await fixture.whenStable();
    expect(shown()).toBe('1 / ?');
  });

  it('calculates the ratio of what is typed', async () => {
    await fixture.whenStable();
    const [groundCoffee, water] = fields();
    await type(groundCoffee, '15');
    await type(water, '240');
    expect(shown()).toBe('1 / 16.00');
    await type(water, '');
    expect(shown()).toBe('1 / ?');
  });
});
