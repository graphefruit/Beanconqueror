import { TestBed } from '@angular/core/testing';

import { CapacitorBarcodeScanner } from '@capacitor/barcode-scanner';

import QR_TRACKING from '../../data/tracking/qrTracking';
import { UIAnalytics } from '../uiAnalytics';
import { QrScannerService } from './qr-scanner.service';
import { scannedCodeKind } from './scanned-code-kind';

const SHARED_BEAN =
  'https://beanconqueror.com/?shareUserBean0=eyJuYW1lIjoiTXkgYmVhbiJ9';

describe('scannedCodeKind', () => {
  const cases: [string, string | undefined, string][] = [
    [
      'a roaster code',
      'https://beanconqueror.com/?qr=e7ada0a6',
      'ROASTER_BEAN',
    ],
    [
      'a roaster code without slash',
      'https://beanconqueror.com?qr=e7ada0a6',
      'ROASTER_BEAN',
    ],
    [
      'an app link of a roaster',
      'beanconqueror://ADD_BEAN_ONLINE?id=e7ada0a6',
      'ROASTER_BEAN',
    ],
    ['a shared bean', SHARED_BEAN, 'SHARED_BEAN'],
    [
      'an app link of a shared bean',
      'beanconqueror://ADD_USER_BEAN?shareUserBean0=x',
      'SHARED_BEAN',
    ],
    ['a bean code', 'beanconqueror://int/bean/3E95E1/START_BREW', 'BEAN_CODE'],
    [
      'a bean code of a tag',
      'https://beanconqueror.com/app/nfc/#3E95E1/DETAIL',
      'BEAN_CODE',
    ],
    ['a foreign link', 'https://example.com/?user=jane', 'UNKNOWN'],
    ['Wi-Fi access', 'WIFI:S:home;T:WPA;P:secret;;', 'UNKNOWN'],
    ['nothing', undefined, 'UNKNOWN'],
  ];
  for (const [what, code, kind] of cases) {
    it(`calls ${what} ${kind}`, () => {
      expect(scannedCodeKind(code)).toBe(kind);
    });
  }
});

describe('QrScannerService', () => {
  let analytics: jasmine.SpyObj<UIAnalytics>;

  beforeEach(() => {
    analytics = jasmine.createSpyObj<UIAnalytics>('UIAnalytics', [
      'trackEvent',
    ]);
    TestBed.configureTestingModule({
      providers: [{ provide: UIAnalytics, useValue: analytics }],
    });
  });

  it('tracks only the kind of the code, never its content', async () => {
    spyOn(CapacitorBarcodeScanner, 'scanBarcode').and.resolveTo({
      ScanResult: SHARED_BEAN,
      format: 0,
    });

    const scanned = await TestBed.inject(QrScannerService).scan();

    expect(scanned).toBe(SHARED_BEAN);
    expect(analytics.trackEvent.calls.allArgs()).toEqual([
      [
        QR_TRACKING.TITLE,
        QR_TRACKING.ACTIONS.SCANNED_LINK.CATEGORY,
        'SHARED_BEAN',
      ],
    ]);
  });
});
