import { SplashScreen, SplashScreenPlugin } from '@capacitor/splash-screen';
import { stringify } from 'safe-stable-stringify';

import { UILog } from '../../services/uiLog';

// Translations are loaded by the app that failed to start, so the page brings its own texts.
const TEXTS = {
  en: {
    heading: 'BeanConqueror could not start',
    advice:
      'Please close the app completely and open it again. If this page comes back, send the details below to info@beanconqueror.com.',
    retry: 'Try again',
    details: 'Details',
  },
  de: {
    heading: 'BeanConqueror konnte nicht starten',
    advice:
      'Bitte schließe die App ganz und öffne sie erneut. Erscheint diese Seite wieder, schicke die Details unten an info@beanconqueror.com.',
    retry: 'Erneut versuchen',
    details: 'Details',
  },
};

function errorText(error: unknown): string {
  return error instanceof Error
    ? `${error.name}: ${error.message}`
    : (stringify(error) ?? '');
}

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  text: string,
  style = '',
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  node.textContent = text;
  node.style.cssText = style;
  return node;
}

/**
 * Replaces the app with a page that names the failure when the app cannot start, instead of
 * leaving the splash screen or a blank page behind.
 */
export async function showStartFailure(
  error: unknown,
  doc: Document = document,
  language: string = navigator.language,
  splash: Pick<SplashScreenPlugin, 'hide'> = SplashScreen,
): Promise<void> {
  console.error('App start failed', error);
  // Before the bootstrap there is no log yet, and the app never started writing it to its file.
  const log = UILog.getInstance() ?? new UILog();
  try {
    log.unhandledError(error);
  } catch {
    // The console entry above is all that is left.
  }

  const lang = language.toLowerCase().startsWith('de') ? 'de' : 'en';
  const texts = TEXTS[lang];
  doc.documentElement.lang = lang;

  const heading = element(doc, 'h1', texts.heading, 'font-size:1.5rem');
  heading.tabIndex = -1;
  const retry = element(
    doc,
    'button',
    texts.retry,
    'min-height:44px;padding:8px 16px;font:inherit',
  );
  retry.type = 'button';
  retry.addEventListener('click', () => doc.defaultView?.location.reload());
  const details = element(doc, 'details', '', 'margin-top:24px');
  details.append(
    element(doc, 'summary', texts.details, 'min-height:44px'),
    element(
      doc,
      'pre',
      errorText(error),
      'white-space:pre-wrap;overflow-wrap:anywhere',
    ),
  );
  const main = element(
    doc,
    'main',
    '',
    'box-sizing:border-box;height:100%;overflow:auto;' +
      'padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));' +
      'font-family:system-ui,sans-serif;line-height:1.5;color:CanvasText;background:Canvas;color-scheme:light dark',
  );
  main.append(heading, element(doc, 'p', texts.advice), retry, details);
  doc.body.replaceChildren(main);
  heading.focus();

  try {
    await log.startFileLog();
    await log.writeToFile();
  } catch {
    // Without a file the entry stays in the console.
  }
  try {
    await splash.hide();
  } catch {
    // Without a splash screen (web) there is nothing to hide.
  }
}
