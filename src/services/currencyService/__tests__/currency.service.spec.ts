import { TestBed } from '@angular/core/testing';

import { UISettingsStorage } from '../../uiSettingsStorage';
import { CurrencyService } from '../currency.service';

describe('CurrencyService', () => {
  let currency: string;
  let service: CurrencyService;

  beforeEach(() => {
    currency = 'EUR';
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ currency }) },
        },
      ],
    });
    service = TestBed.inject(CurrencyService);
  });

  it('offers the currencies with their symbols', () => {
    const currencies = service.getCurrencies();

    expect(currencies.EUR).toBe('€');
    expect(currencies.USD).toBe('$');
    expect(currencies.JPY).toBe('¥');
  });

  it('shows the symbol of the currency chosen in the settings', () => {
    expect(service.getActualCurrencySymbol()).toBe('€');

    currency = 'GBP';

    expect(service.getActualCurrencySymbol()).toBe('£');
  });
});
