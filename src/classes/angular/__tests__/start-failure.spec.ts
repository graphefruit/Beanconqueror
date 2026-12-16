import { UILog } from '../../../services/uiLog';
import { showStartFailure } from '../start-failure';

describe('showStartFailure', () => {
  let frame: HTMLIFrameElement;
  let doc: Document;
  let splash: jasmine.SpyObj<{ hide: () => Promise<void> }>;

  // A frame of its own, so the page can take the focus without replacing the test runner.
  beforeEach(() => {
    frame = document.createElement('iframe');
    document.body.append(frame);
    doc = frame.contentDocument!;
    doc.body.innerHTML = '<app-root></app-root>';
    splash = jasmine.createSpyObj('SplashScreen', { hide: Promise.resolve() });
    spyOn(console, 'error');
  });

  afterEach(() => frame.remove());

  it('replaces the empty app with a focused page that names the failure', async () => {
    await showStartFailure(
      new Error('NG0201: No provider'),
      doc,
      'en-US',
      splash,
    );

    expect(doc.querySelector('app-root')).toBeNull();
    const heading = doc.querySelector<HTMLElement>('main h1');
    expect(heading.textContent).toBe('BeanConqueror could not start');
    expect(doc.activeElement).toBe(heading);
    expect(doc.documentElement.lang).toBe('en');
    expect(doc.querySelector('main button')?.textContent).toBe('Try again');
    expect(doc.querySelector('main details')?.textContent).toContain(
      'NG0201: No provider',
    );
  });

  it('reads heading, advice, button and details in that order', async () => {
    await showStartFailure(new Error('boom'), doc, 'en', splash);

    const order = [...doc.querySelector('main').children].map(
      (element) => element.tagName,
    );
    expect(order).toEqual(['H1', 'P', 'BUTTON', 'DETAILS']);
  });

  it('speaks German to a German device', async () => {
    await showStartFailure(new Error('boom'), doc, 'de-AT', splash);

    expect(doc.documentElement.lang).toBe('de');
    expect(doc.querySelector('h1')?.textContent).toBe(
      'BeanConqueror konnte nicht starten',
    );
    expect(doc.querySelector('button')?.textContent).toBe('Erneut versuchen');
  });

  it('logs the error to the log file and hides the splash screen', async () => {
    const unhandledError = jasmine.createSpy('unhandledError');
    const startFileLog = jasmine.createSpy('startFileLog').and.resolveTo();
    const writeToFile = jasmine.createSpy('writeToFile').and.resolveTo();
    spyOn(UILog, 'getInstance').and.returnValue({
      unhandledError,
      startFileLog,
      writeToFile,
    } as Partial<UILog> as UILog);
    const error = new Error('boom');

    await showStartFailure(error, doc, 'en', splash);

    expect(console.error).toHaveBeenCalledWith('App start failed', error);
    expect(unhandledError).toHaveBeenCalledWith(error);
    expect(startFileLog).toHaveBeenCalledBefore(writeToFile);
    expect(writeToFile).toHaveBeenCalled();
    expect(splash.hide).toHaveBeenCalled();
  });

  it('writes the error to the log file before the app created its log', async () => {
    spyOn(UILog, 'getInstance').and.returnValue(undefined);
    const unhandledError = spyOn(UILog.prototype, 'unhandledError');
    const startFileLog = spyOn(UILog.prototype, 'startFileLog').and.resolveTo();
    const writeToFile = spyOn(UILog.prototype, 'writeToFile').and.resolveTo();
    const error = new Error('NG05104');

    await showStartFailure(error, doc, 'en', splash);

    expect(unhandledError).toHaveBeenCalledWith(error);
    expect(startFileLog).toHaveBeenCalledBefore(writeToFile);
    expect(writeToFile).toHaveBeenCalled();
  });

  it('still shows the page when logging or the splash screen fail', async () => {
    spyOn(UILog, 'getInstance').and.returnValue(undefined);
    spyOn(UILog.prototype, 'startFileLog').and.rejectWith(new Error('no file'));
    splash.hide.and.rejectWith(new Error('no splash'));

    await showStartFailure('not an error', doc, 'en', splash);

    expect(doc.querySelector('h1')).not.toBeNull();
    expect(doc.querySelector('details')?.textContent).toContain('not an error');
  });
});
