import { TestBed } from '@angular/core/testing';

import { UILog } from '../../uiLog';
import { ProductPageService } from '../product-page.service';

const URL = 'https://roaster.example/kiambu?token=secret';
const STORY =
  'Grown by smallholders around the Karatu factory and dried slowly on raised beds for three weeks. Süß.';

describe('ProductPageService', () => {
  let service: ProductPageService;
  let fetchSpy: jasmine.Spy<typeof fetch>;
  let log: jasmine.Spy;

  beforeEach(() => {
    log = jasmine.createSpy('log');
    fetchSpy = spyOn(globalThis, 'fetch');
    TestBed.configureTestingModule({
      providers: [{ provide: UILog, useValue: { log } }],
    });
    service = TestBed.inject(ProductPageService);
  });

  afterEach(() => {
    // The address may hold tokens of the user.
    expect(JSON.stringify(log.calls.allArgs())).not.toContain('roaster');
    expect(JSON.stringify(log.calls.allArgs())).not.toContain('secret');
  });

  function answer(
    body: BodyInit,
    type = 'text/html; charset=utf-8',
    status = 200,
  ): void {
    fetchSpy.and.resolveTo(
      new Response(body, { status, headers: { 'Content-Type': type } }),
    );
  }

  it('reads the text of the page without credentials', async () => {
    answer(`<body><p>${STORY}</p></body>`);

    expect(await service.read(URL)).toBe(STORY);
    expect(fetchSpy).toHaveBeenCalledOnceWith(
      URL,
      jasmine.objectContaining({ credentials: 'omit' }),
    );
    expect(log).not.toHaveBeenCalled();
  });

  it('reads a page in its own character set', async () => {
    const latin = Uint8Array.from(`<body><p>${STORY}</p></body>`, (char) =>
      char.charCodeAt(0),
    );
    answer(latin, 'text/html; charset=iso-8859-1');

    expect(await service.read(URL)).toBe(STORY);
  });

  it('reads a page with an unknown character set as UTF-8', async () => {
    answer(`<body><p>${STORY}</p></body>`, 'text/html; charset=nonsense');

    expect(await service.read(URL)).toBe(STORY);
  });

  it('stops reading a page without end', async () => {
    let chunks = 0;
    const chunk = new TextEncoder().encode('<p>more</p>'.repeat(50_000));
    answer(
      new ReadableStream<Uint8Array>({
        start: (stream) =>
          stream.enqueue(new TextEncoder().encode(`<p>${STORY}</p>`)),
        pull: (stream) => {
          chunks++;
          stream.enqueue(chunk);
        },
      }),
    );

    expect(await service.read(URL)).toContain(STORY);
    expect(chunks).toBeLessThan(10);
  });

  it('gives nothing for a refusal, another kind of file or an empty page', async () => {
    answer(`<body><p>${STORY}</p></body>`, 'text/html', 403);
    expect(await service.read(URL)).toBeUndefined();

    answer('%PDF', 'application/pdf');
    expect(await service.read(URL)).toBeUndefined();

    answer('<body></body>');
    expect(await service.read(URL)).toBeUndefined();

    expect(log).toHaveBeenCalledTimes(3);
  });

  it('gives nothing without a network and says so in the log', async () => {
    fetchSpy.and.rejectWith(new TypeError(`Failed to fetch ${URL}`));

    expect(await service.read(URL)).toBeUndefined();
    expect(log).toHaveBeenCalledOnceWith(
      '[Product page] not readable: TypeError',
    );
  });

  describe('that does not answer', () => {
    beforeEach(() => {
      jasmine.clock().install();
      fetchSpy.and.callFake(
        (_url, options) =>
          new Promise<Response>((_, fail) => {
            const signal = options?.signal;
            const stop = () => fail(new DOMException('', 'AbortError'));
            if (signal?.aborted) {
              stop();
            }
            signal?.addEventListener('abort', stop);
          }),
      );
    });

    afterEach(() => jasmine.clock().uninstall());

    it('is given up after ten seconds', async () => {
      const read = service.read(URL);
      jasmine.clock().tick(10_000);

      expect(await read).toBeUndefined();
      expect(log).toHaveBeenCalledTimes(1);
    });

    it('is given up at once when the user cancels, without a log', async () => {
      const cancel = new AbortController();
      const read = service.read(URL, cancel.signal);
      cancel.abort();

      expect(await read).toBeUndefined();
      expect(await service.read(URL, cancel.signal)).toBeUndefined();
      expect(log).not.toHaveBeenCalled();
    });
  });
});
