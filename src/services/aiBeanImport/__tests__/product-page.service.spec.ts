import { TestBed } from '@angular/core/testing';

import { textSummary } from '../../../classes/log/logSummary';
import { KAFFEESURIUM_PAGE } from '../../../stores/beans/__tests__/product-pages.fixture';
import { UILog } from '../../uiLog';
import { ProductPageService } from '../product-page.service';

const URL = 'https://roaster.example/kiambu?token=secret';
const STORY =
  'Grown by smallholders around the Karatu factory and dried slowly on raised beds for three weeks. Süß.';
const PAGE = `<body><p>${STORY}</p></body>`;

/** The page in ISO-8859-1. */
function latin(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

function response(
  body: BodyInit,
  type = 'text/html; charset=utf-8',
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': type, ...headers },
  });
}

describe('ProductPageService', () => {
  let service: ProductPageService;
  let get: jasmine.Spy<typeof fetch>;
  let log: jasmine.Spy;

  beforeEach(() => {
    log = jasmine.createSpy('log');
    // CapacitorHttp is a plugin proxy that a spy cannot replace; on the web it goes through fetch.
    get = spyOn(globalThis, 'fetch');
    TestBed.configureTestingModule({
      providers: [{ provide: UILog, useValue: { log } }],
    });
    service = TestBed.inject(ProductPageService);
  });

  /** What the log says went wrong. */
  function problems(): unknown[] {
    return log.calls
      .allArgs()
      .filter(([line]) => String(line).includes('not readable'));
  }

  afterEach(() => {
    // The address may hold tokens of the user.
    expect(JSON.stringify(log.calls.allArgs())).not.toMatch(/roaster|secret/);
  });

  it('reads the text of the page without spoofing a browser user agent', async () => {
    get.and.resolveTo(response(PAGE));

    expect(await service.read(URL)).toBe(STORY);
    expect(get.calls.mostRecent().args[0]).toBe(URL);
    const headers = new Headers(get.calls.mostRecent().args[1]?.headers);
    expect(headers.get('User-Agent')).toBeNull();
    expect(log.calls.allArgs()).toEqual([
      ['[Product page] reading'],
      [`[Product page] read: ${textSummary(STORY)}`],
    ]);
  });

  it('retries once with the browser user agent when a shop answers 403', async () => {
    get.and.returnValues(
      Promise.resolve(response('Forbidden', 'text/html', 403)),
      Promise.resolve(response(PAGE)),
    );

    expect(await service.read(URL)).toBe(STORY);
    expect(get).toHaveBeenCalledTimes(2);
    expect(
      new Headers(get.calls.argsFor(0)[1]?.headers).get('User-Agent'),
    ).toBeNull();
    expect(
      new Headers(get.calls.argsFor(1)[1]?.headers).get('User-Agent'),
    ).toBe(navigator.userAgent);
  });

  it('reads the origin of a shop page but logs only the start of its text', async () => {
    get.and.resolveTo(response(KAFFEESURIUM_PAGE));

    const text = await service.read(URL);

    expect(text).toContain('Varietät: Castillo, Colombia');
    expect(text).not.toContain('Tzintelaj');
    const logged = log.calls.allArgs().join('\n');
    expect(logged).toContain(`… (${text?.length} chars)`);
    expect(logged).not.toContain('Castillo');
  });

  it('reads a page in the character set of its header', async () => {
    get.and.resolveTo(response(latin(PAGE), 'text/html; charset=iso-8859-1'));

    expect(await service.read(URL)).toBe(STORY);
  });

  it('reads a page in the character set of its meta tag', async () => {
    for (const meta of [
      '<meta charset="iso-8859-1">',
      '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">',
    ]) {
      get.and.resolveTo(response(latin(meta + PAGE), 'text/html'));

      expect(await service.read(URL)).toBe(STORY);
    }
  });

  it('reads a page with an unknown character set as UTF-8', async () => {
    get.and.resolveTo(response(PAGE, 'text/html; charset=nonsense'));

    expect(await service.read(URL)).toBe(STORY);
  });

  it('follows a redirect the native client leaves to it', async () => {
    get.and.returnValues(
      Promise.resolve(
        response('', 'text/html', 301, {
          Location: 'https://roaster.example/new',
        }),
      ),
      Promise.resolve(response(PAGE)),
    );

    expect(await service.read('http://roaster.example/old')).toBe(STORY);
    expect(get.calls.mostRecent().args[0]).toBe('https://roaster.example/new');
  });

  it('asks for a page without the fragment of its address, also after a redirect', async () => {
    get.and.returnValues(
      Promise.resolve(
        response('', 'text/html', 301, { Location: '/kiambu-aa#notes' }),
      ),
      Promise.resolve(response(PAGE)),
    );

    expect(
      await service.read('https://roaster.example/kiambu?lot=3#reviews'),
    ).toBe(STORY);
    expect(get.calls.allArgs().map(([url]) => url)).toEqual([
      'https://roaster.example/kiambu?lot=3',
      'https://roaster.example/kiambu-aa',
    ]);
  });

  it('gives up on redirects without end or away from the web', async () => {
    const to = (location: string) => () =>
      Promise.resolve(response('', 'text/html', 302, { Location: location }));
    get.and.callFake(to('/again'));
    expect(await service.read(URL)).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(6);

    get.calls.reset();
    get.and.callFake(to('intent://open'));
    expect(await service.read(URL)).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('gives nothing for a refusal, another kind of file or an empty page', async () => {
    get.and.resolveTo(response('Forbidden', 'text/html', 403));
    expect(await service.read(URL)).toBeUndefined();

    get.and.resolveTo(response('%PDF', 'application/pdf'));
    expect(await service.read(URL)).toBeUndefined();

    get.and.resolveTo(response('<body></body>'));
    expect(await service.read(URL)).toBeUndefined();

    expect(problems().length).toBe(3);
  });

  it('gives nothing without a network and says so in the log', async () => {
    get.and.rejectWith(new TypeError(`Failed to fetch ${URL}`));

    expect(await service.read(URL)).toBeUndefined();
    expect(problems()).toEqual([['[Product page] not readable: TypeError']]);
  });

  describe('that does not answer', () => {
    beforeEach(() => {
      jasmine.clock().install();
      get.and.returnValue(new Promise<Response>(() => undefined));
    });

    afterEach(() => jasmine.clock().uninstall());

    it('is given up after ten seconds', async () => {
      const read = service.read(URL);
      jasmine.clock().tick(10_000);

      expect(await read).toBeUndefined();
      expect(problems().length).toBe(1);
    });

    it('is given up at once when the user cancels, without a log', async () => {
      const cancel = new AbortController();
      const read = service.read(URL, cancel.signal);
      cancel.abort();

      expect(await read).toBeUndefined();
      expect(await service.read(URL, cancel.signal)).toBeUndefined();
      expect(problems()).toEqual([]);
    });
  });
});
