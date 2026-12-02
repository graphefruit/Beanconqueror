import { TestBed } from '@angular/core/testing';

import {
  CapacitorBarcodeScanner,
  CapacitorBarcodeScannerTypeHint,
} from '@capacitor/barcode-scanner';

import { itKnownWrong } from '../../../test-utils/known-wrong';
import { UIAnalytics } from '../../uiAnalytics';
import { QrScannerService } from '../qr-scanner.service';

/** A shared bean as a link holds it: all its data in the address. */
const SHARED_BEAN_LINK =
  'https://beanconqueror.com/app/userbean/?shareUserBean0=CgRHdWppEgRSb2FzdGVyeQ==';

describe('QrScannerService', () => {
  let service: QrScannerService;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    trackEvent = jasmine.createSpy('trackEvent');
    spyOn(CapacitorBarcodeScanner, 'scanBarcode').and.resolveTo({
      ScanResult: SHARED_BEAN_LINK,
      format: CapacitorBarcodeScannerTypeHint.QR_CODE,
    });
    TestBed.configureTestingModule({
      providers: [
        QrScannerService,
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    service = TestBed.inject(QrScannerService);
  });

  it('hands on what was scanned and counts the scan', async () => {
    expect(await service.scan()).toBe(SHARED_BEAN_LINK);

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent.calls.mostRecent().args.slice(0, 2)).toEqual([
      'QR',
      'SCANNED_LINK',
    ]);
  });

  itKnownWrong(
    'does not send what was scanned to the analytics',
    'the whole content of the code is sent, a shared bean with all its data',
    async () => {
      await service.scan();

      for (const args of trackEvent.calls.allArgs()) {
        expect(args.join(' ')).not.toContain('shareUserBean0');
      }
    },
  );
});
