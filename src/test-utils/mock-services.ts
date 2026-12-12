import { TranslateService } from '@ngx-translate/core';
import { EMPTY, of } from 'rxjs';

/** The loader is a plain spy object, not a TranslateLoader with methods. */
export type MockTranslateService = Omit<
  jasmine.SpyObj<TranslateService>,
  'currentLang' | 'currentLoader'
> & {
  currentLang: string;
  currentLoader: { getTranslation: jasmine.Spy };
};

/**
 * Create a mock TranslateService for testing.
 */
export function createMockTranslateService(
  translations: Record<string, any> = {},
): MockTranslateService {
  const loaderSpy = jasmine.createSpyObj('TranslateLoader', ['getTranslation']);
  loaderSpy.getTranslation.and.callFake((lang: string) => {
    return of(translations[lang] || {});
  });

  const spy = jasmine.createSpyObj('TranslateService', [
    'instant',
    'getLangs',
    'getCurrentLang',
  ]) as MockTranslateService;

  spy.instant.and.callFake((key: string) => translations[key] || key);
  spy.getLangs.and.returnValue([]);
  spy.getCurrentLang.and.returnValue('en');
  spy.currentLang = 'en';
  spy.currentLoader = loaderSpy;

  return spy;
}

/**
 * Create a mock UILog that captures log calls.
 */
export function createMockUILog(): jasmine.SpyObj<any> & {
  logs: string[];
  errors: string[];
  debugLogs: string[];
} {
  const logs: string[] = [];
  const errors: string[] = [];
  const debugLogs: string[] = [];

  const spy = jasmine.createSpyObj('UILog', [
    'log',
    'info',
    'error',
    'debug',
    'warn',
  ]);
  spy.log.and.callFake((msg: string) => logs.push(msg));
  spy.error.and.callFake((msg: string) => errors.push(msg));
  spy.debug.and.callFake((msg: string) => debugLogs.push(msg));

  return Object.assign(spy, { logs, errors, debugLogs });
}

/**
 * Create a mock UIAlert for testing.
 */
export function createMockUIAlert(): jasmine.SpyObj<any> {
  return jasmine.createSpyObj('UIAlert', [
    'showLoadingSpinner',
    'hideLoadingSpinner',
    'setLoadingSpinnerMessage',
    'showMessage',
  ]);
}

/**
 * Create a mock UIImage for testing.
 */
export function createMockUIImage(): jasmine.SpyObj<any> {
  return jasmine.createSpyObj('UIImage', [
    'checkCameraPermission',
    'showOptionChooser',
  ]);
}

/**
 * Create a mock UIFileHelper for testing.
 */
export function createMockUIFileHelper(): jasmine.SpyObj<any> {
  return jasmine.createSpyObj('UIFileHelper', [
    'generateInternalPath',
    'writeInternalFileFromBase64',
    'readInternalFileAsBase64',
    'deleteInternalFile',
  ]);
}

/**
 * Create a mock ModalController for testing.
 */
export function createMockModalController(): jasmine.SpyObj<any> {
  return jasmine.createSpyObj('ModalController', ['dismiss']);
}

/**
 * Create a mock UISettingsStorage for testing.
 * Call `getSettings.and.returnValue(mySettings)` to configure the returned settings.
 * `attachOnEvent()` emits no storage events unless configured.
 */
export function createMockUISettingsStorage(): jasmine.SpyObj<any> {
  const spy = jasmine.createSpyObj('UISettingsStorage', [
    'getSettings',
    'attachOnEvent',
  ]);
  spy.attachOnEvent.and.returnValue(EMPTY);
  return spy;
}

/**
 * Create a mock UIBeanHelper for testing.
 * fieldVisible() mirrors the real implementation: returns true if the flag is true.
 */
export function createMockUIBeanHelper(): jasmine.SpyObj<any> {
  const spy = jasmine.createSpyObj('UIBeanHelper', ['fieldVisible']);
  spy.fieldVisible.and.callFake((flag: boolean) => flag === true);
  return spy;
}
