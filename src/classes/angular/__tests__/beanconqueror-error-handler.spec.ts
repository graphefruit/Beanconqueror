import { UILog } from '../../../services/uiLog';
import { BeanconquerorErrorHandler } from '../BeanconquerorErrorHandler';

describe('BeanconquerorErrorHandler', () => {
  const inner = new Error('disk full');
  const outer = Object.assign(new Error('save failed'), {
    ngOriginalError: Object.assign(new Error('write failed'), {
      ngOriginalError: inner,
    }),
  });
  let consoleError: jasmine.Spy;

  beforeEach(() => (consoleError = spyOn(console, 'error')));

  it('logs an error and the first one of its chain', () => {
    const unhandledError = jasmine.createSpy('unhandledError');
    spyOn(UILog, 'getInstance').and.returnValue({
      unhandledError,
    } as unknown as UILog);

    new BeanconquerorErrorHandler().handleError(outer);

    expect(unhandledError.calls.allArgs()).toEqual([[outer], [inner]]);
  });

  it('still shows both on the console when the log fails', () => {
    spyOn(UILog, 'getInstance').and.throwError('no log yet');

    expect(() =>
      new BeanconquerorErrorHandler().handleError(outer),
    ).not.toThrow();

    expect(consoleError.calls.allArgs()).toEqual([
      ['ERROR', outer],
      ['ORIGINAL ERROR', inner],
    ]);
  });
});
