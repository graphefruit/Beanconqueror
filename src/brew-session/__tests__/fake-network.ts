type Answer = (path: string, request: RequestInit) => Promise<Response>;

/** Who answers at which address in the test that runs. */
const answers = new Map<string, Answer>();

/**
 * Stands in for the network at one address: what the app asks there goes to
 * `answer`, everything else goes on as before. In a browser CapacitorHttp
 * asks through fetch(), so this catches its requests as well.
 */
export function answerAt(address: string, answer: Answer): void {
  // Jasmine takes the spy of a test away with its end.
  if (!jasmine.isSpy((window as { fetch: jasmine.Func }).fetch)) {
    answers.clear();
    const network = window.fetch.bind(window);
    spyOn(window, 'fetch').and.callFake((url, request = {}) => {
      const asked = typeof url === 'string' ? url : '';
      const known = [...answers.keys()].find((at) => asked.startsWith(at));
      return known === undefined
        ? network(url, request)
        : answers.get(known)(asked.slice(known.length), request);
    });
  }
  answers.set(address, answer);
}

/** Not a real Response, whose body is read over several tasks. */
export function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: () => Promise.resolve(data),
  } as Response;
}

/** What fetch() does when nobody is there. */
export function unreachable(): Promise<Response> {
  return Promise.reject(new TypeError('Failed to fetch'));
}
