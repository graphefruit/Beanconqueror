import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { UILog } from '../../uiLog';
import { ServerCommunicationService } from '../server-communication.service';

describe('ServerCommunicationService', () => {
  const URL = `${environment.API_URL}Roaster/GetBeanFromQrCodeId?id=e7ada0a6`;
  let service: ServerCommunicationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UILog, useValue: { log: () => undefined } },
      ],
    });
    service = TestBed.inject(ServerCommunicationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('getBeanInformation', () => {
    it('hands over the bean of a roaster code', async () => {
      const loaded = service.getBeanInformation('e7ada0a6');
      http.expectOne(URL).flush({ name: 'Kiambu AA', error: null });

      expect(await loaded).toEqual({
        ok: true,
        bean: jasmine.objectContaining({ name: 'Kiambu AA' }),
      });
    });

    it('tells a missing connection from an error of the server', async () => {
      const offline = service.getBeanInformation('e7ada0a6');
      http.expectOne(URL).error(new ProgressEvent('error'), { status: 0 });
      expect(await offline).toEqual({ ok: false, reason: 'offline' });

      const failed = service.getBeanInformation('e7ada0a6');
      http
        .expectOne(URL)
        .flush('gone', { status: 404, statusText: 'Not Found' });
      expect(await failed).toEqual({ ok: false, reason: 'failed' });
    });

    it('tells an unapproved bean from another error in the answer', async () => {
      const notApproved = service.getBeanInformation('e7ada0a6');
      http
        .expectOne(URL)
        .flush({ name: '', error: { errorCode: 'beannotapproved' } });
      expect(await notApproved).toEqual({ ok: false, reason: 'notApproved' });

      const notFound = service.getBeanInformation('e7ada0a6');
      http.expectOne(URL).flush({ name: '', error: { errorCode: 'other' } });
      expect(await notFound).toEqual({ ok: false, reason: 'failed' });
    });

    it('calls an empty answer a failure', async () => {
      const loaded = service.getBeanInformation('e7ada0a6');
      http.expectOne(URL).flush(null);

      expect(await loaded).toEqual({ ok: false, reason: 'failed' });
    });
  });
});
