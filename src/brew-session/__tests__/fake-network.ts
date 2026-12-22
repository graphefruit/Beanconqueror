/**
 * Stands in for the network at one address: what the app asks there goes to
 * `answer`, everything else goes on as before. In a browser CapacitorHttp
 * asks through fetch(), so this catches its requests as well.
 */
export function answerAt(
  address: string,
  answer: (path: string, request: RequestInit) => Promise<Response>,
): void {
  const network = window.fetch.bind(window);
  spyOn(window, 'fetch').and.callFake((url, request = {}) =>
    typeof url === 'string' && url.startsWith(address)
      ? answer(url.slice(address.length), request)
      : network(url, request),
  );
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
