import { HttpErrorResponse } from '@angular/common/http';

import { TimeoutError } from 'rxjs';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import {
  beanLoadProblem,
  CANNOT_READ_AFTER_MS,
  cannotReadCodes,
  classifyCode,
  codeFound,
  loadedBeanProblem,
  nfcRow,
  nfcWriteProblem,
  nfcWrittenHint,
  noCodeHint,
  readErrorsAt,
  reportedCode,
  scanButtonLabel,
  scanProblemView,
  tagOutcome,
  typedCodeLink,
} from '../bean-scan-rules';

const TAG_LINK = 'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW';

function uriRecord(uri: string) {
  return {
    tnf: 1,
    type: [0x55],
    payload: [0, ...new TextEncoder().encode(uri)],
  };
}

describe('bean scan rules', () => {
  describe('beanLoadProblem', () => {
    it('calls a request without an answer a missing connection', () => {
      expect(beanLoadProblem(new TimeoutError())).toBe('offline');
      expect(beanLoadProblem(new HttpErrorResponse({ status: 0 }))).toBe(
        'offline',
      );
    });

    it('calls any answer of the server with an error a failure', () => {
      for (const status of [404, 500]) {
        expect(beanLoadProblem(new HttpErrorResponse({ status }))).toBe(
          'failed',
        );
      }
      expect(beanLoadProblem(new Error('parse'))).toBe('failed');
    });
  });

  describe('loadedBeanProblem', () => {
    it('reads the error the server answers in the body', () => {
      expect(loadedBeanProblem({ error: null })).toBeUndefined();
      expect(
        loadedBeanProblem({
          error: { errorCode: 'beannotapproved' } as never,
        }),
      ).toBe('notApproved');
      expect(
        loadedBeanProblem({ error: { errorCode: 'beannotfound' } as never }),
      ).toBe('failed');
      expect(loadedBeanProblem(null)).toBe('failed');
    });
  });

  describe('scanProblemView', () => {
    it('offers to add a bean by hand while the roaster has not approved it', () => {
      expect(scanProblemView({ kind: 'notApproved' })).toEqual({
        title: 'SCAN_NOT_APPROVED_TITLE',
        text: 'SCAN_NOT_APPROVED',
        icon: 'lock-closed-outline',
        actions: ['manual', 'close'],
      });
    });

    it('offers to try again or add by hand when the server fails', () => {
      expect(scanProblemView({ kind: 'failed' })).toEqual({
        title: 'SCAN_FAILED_TITLE',
        text: 'SCAN_FAILED',
        icon: 'alert-circle-outline',
        actions: ['retry', 'manual'],
      });
    });

    it('offers to try again or later without a connection', () => {
      expect(scanProblemView({ kind: 'offline' })).toEqual({
        title: 'SCAN_OFFLINE_TITLE',
        text: 'SCAN_OFFLINE',
        icon: 'cloud-offline-outline',
        actions: ['retry', 'later'],
      });
    });

    it('opens a foreign code only when it is a web link', () => {
      expect(
        scanProblemView({ kind: 'unknown', content: 'https://shop.example' })
          .actions,
      ).toEqual(['rescan', 'openLink', 'manual']);
      expect(
        scanProblemView({ kind: 'unknown', content: 'javascript:alert(1)' })
          .actions,
      ).toEqual(['rescan', 'manual']);
      expect(scanProblemView({ kind: 'unknown', content: 'hello' }).title).toBe(
        'SCAN_UNKNOWN_TITLE',
      );
    });

    it('names a web link without its scheme and other content as it is', () => {
      const link = scanProblemView({
        kind: 'unknown',
        content: 'https://shop.example/beans',
      });
      expect([link.text, link.content]).toEqual([
        'SCAN_UNKNOWN_LINK',
        'shop.example/beans',
      ]);
      const other = scanProblemView({ kind: 'unknown', content: 'hello' });
      expect([other.text, other.content]).toEqual(['SCAN_UNKNOWN', 'hello']);
    });

    it('only closes for a tin code of a bean not on this device', () => {
      expect(scanProblemView({ kind: 'gone' })).toEqual({
        title: 'BEAN_CODE_NOT_FOUND_TITLE',
        text: 'SCAN_GONE',
        icon: 'beanconqueror-nodo-coffee-bean',
        actions: ['close'],
      });
    });
  });

  describe('classifyCode', () => {
    it('knows every link of the app, in the order the app tries them', () => {
      const kinds = [
        'https://beanconqueror.com/app/sanremo-you-profile/#v1?qr=1',
        'https://beanconqueror.com/?qr=e7ada0a6',
        'https://roaster.example/bean?qr=e7ada0a6',
        'beanconqueror://ADD_BEAN_ONLINE?id=b41c09f2',
        'https://beanconqueror.com/?shareUserBean0=abc',
        'beanconqueror://ADD_USER_BEAN?shareUserBean0=abc',
        'beanconqueror://ADD_BREWS?shareBrews0=abc',
        'beanconqueror://ADD_BREW/?shareBrew0=abc',
        'beanconqueror://NEW_MILL',
        'beanconqueror://VISUALIZER_SHARE?code=JRKJ',
        'https://beanconqueror.com/app/visualizer/importVisualizer.html?visualizerShare=JRKJ',
        'https://beanconqueror.com/app/roaster/bean.html?id=e7ada0a6',
        TAG_LINK,
        'beanconqueror://int/bean/3E95E1/EDIT',
        'https://example.com/shop',
        'https://shop.example/print/x',
        'https://shop.example/blueprint/bean.html?id=1',
        'https://shop.example/x/int/bean/3E95E1/EDIT',
        'hello',
      ].map((link) => classifyCode(link).kind);

      expect(kinds).toEqual([
        'sanremoProfile',
        'roasterBean',
        'roasterBean',
        'roasterBean',
        'sharedBean',
        'sharedBean',
        'brews',
        'brew',
        'quickAction',
        'visualizer',
        'visualizer',
        'roasterBean',
        'beanCode',
        'beanCode',
        'unknown',
        'unknown',
        'unknown',
        'unknown',
        'unknown',
      ]);
    });

    it('takes the id of a roaster bean from each of its links', () => {
      expect(classifyCode('https://beanconqueror.com/?qr=e7ada0a6')).toEqual({
        kind: 'roasterBean',
        id: 'e7ada0a6',
      });
      expect(
        classifyCode('beanconqueror://ADD_BEAN_ONLINE?id=b41c09f2'),
      ).toEqual({ kind: 'roasterBean', id: 'b41c09f2' });
      expect(
        classifyCode('https://beanconqueror.com/bean.html?id=e7ada0a6'),
      ).toEqual({ kind: 'roasterBean', id: 'e7ada0a6' });
    });

    it('takes the code of a Visualizer shot', () => {
      expect(
        classifyCode('beanconqueror://VISUALIZER_SHARE?code=JRKJ'),
      ).toEqual({ kind: 'visualizer', code: 'JRKJ' });
      expect(
        classifyCode('https://beanconqueror.com?visualizerShare=AB12'),
      ).toEqual({ kind: 'visualizer', code: 'AB12' });
    });

    it('names the quick action of a link of the shortcuts', () => {
      expect(classifyCode('beanconqueror://start_brew/')).toEqual({
        kind: 'quickAction',
        action: 'Brew',
      });
    });

    it('reads code and action of a tin code, also of the tag page', () => {
      expect(classifyCode(TAG_LINK)).toEqual({
        kind: 'beanCode',
        link: { code: '3E95E1', action: 'START_BREW' as never },
      });
      // An internal link with an action the app does not know: no bean to find.
      expect(classifyCode('beanconqueror://int/bean/3E95E1/FLY')).toEqual({
        kind: 'beanCode',
        link: undefined,
      });
    });
  });

  describe('reportedCode', () => {
    it('keeps the link of the code of a roaster, which is public', () => {
      for (const link of [
        'https://beanconqueror.com/?qr=e7ada0a6',
        'beanconqueror://ADD_BEAN_ONLINE?id=b41c09f2',
        'https://beanconqueror.com/app/roaster/bean.html?id=e7ada0a6',
      ]) {
        expect(reportedCode(link)).toBe(link);
      }
    });

    it('keeps only the kind of any other code, which can hold a bean, a brew or a name', () => {
      expect(
        [
          'https://beanconqueror.com/app/sanremo-you-profile/#v1?qr=1',
          'https://beanconqueror.com/app/userbean/?shareUserBean0=abc',
          'beanconqueror://ADD_BREWS?shareBrew0=abc',
          'beanconqueror://ADD_BREW?shareBrew0=abc',
          'beanconqueror://NEW_MILL?note=abc',
          'https://beanconqueror.com/?visualizerShare=JRKJ',
          TAG_LINK,
          'WIFI:S:Home;P:secret;;',
        ].map(reportedCode),
      ).toEqual([
        'sanremoProfile',
        'sharedBean',
        'brews',
        'brew',
        'quickAction',
        'visualizer',
        'beanCode',
        'unknown',
      ]);
    });
  });

  describe('scanButtonLabel', () => {
    it('names NFC only where the device can read tags', () => {
      expect(scanButtonLabel('none')).toBe('SCAN_PACK_CAMERA');
      expect(scanButtonLabel('off')).toBe('SCAN_PACK_CAMERA_NFC');
      expect(scanButtonLabel('on')).toBe('SCAN_PACK_CAMERA_NFC');
    });
  });

  describe('nfcRow', () => {
    it('shows no row on a device without NFC', () => {
      expect(nfcRow('none', 'ios', 'idle')).toBeUndefined();
      expect(nfcRow('none', 'android', 'foreign')).toBeUndefined();
    });

    it('tells on Android that it reads along with the camera', () => {
      expect(nfcRow('on', 'android', 'idle')).toEqual({
        text: 'SCAN_NFC_HOLD',
        detail: 'SCAN_NFC_READING_ALONG',
        politeness: 'polite',
        warn: false,
        action: undefined,
      });
    });

    it('offers "Read NFC" on the iPhone', () => {
      expect(nfcRow('on', 'ios', 'idle')).toEqual({
        text: 'SCAN_NFC_HOLD',
        detail: undefined,
        politeness: 'polite',
        warn: false,
        action: 'read',
      });
    });

    it('hides "Read NFC" while the system sheet of the iPhone reads', () => {
      expect(nfcRow('on', 'ios', 'reading')).toEqual({
        text: 'SCAN_NFC_READING',
        detail: undefined,
        politeness: 'polite',
        warn: false,
        action: undefined,
      });
    });

    it('offers the settings when NFC is switched off', () => {
      expect(nfcRow('off', 'android', 'idle')).toEqual({
        text: 'SCAN_NFC_OFF',
        detail: undefined,
        politeness: 'polite',
        warn: true,
        action: 'settings',
      });
      // Switched off wins over what the reader saw last.
      expect(nfcRow('off', 'android', 'foreign')?.action).toBe('settings');
    });

    // The row has no symbol, so its words say what it is about.
    it('names NFC in each state', () => {
      for (const [language, texts] of Object.entries({ de, en })) {
        for (const event of [
          'idle',
          'reading',
          'foreign',
          'notRead',
        ] as const) {
          const { text } = nfcRow('on', 'ios', event);
          expect(texts[text])
            .withContext(`${language} ${event}`)
            .toContain('NFC');
        }
      }
    });

    for (const [event, text] of [
      ['foreign', 'SCAN_NFC_FOREIGN'],
      ['notRead', 'SCAN_NFC_NOT_READ'],
    ] as const) {
      it(`speaks the ${event} tag at once and keeps the way to read again`, () => {
        expect(nfcRow('on', 'android', event)).toEqual({
          text,
          detail: undefined,
          politeness: 'assertive',
          warn: true,
          action: undefined,
        });
        expect(nfcRow('on', 'ios', event)?.action).toBe('read');
      });
    }
  });

  describe('noCodeHint', () => {
    it('names the ways the device has', () => {
      expect(noCodeHint('on', 'android', true)).toBe(
        'SCAN_NO_CODE_LIGHT_NFC_HOLD',
      );
      expect(noCodeHint('off', 'android', true)).toBe(
        'SCAN_NO_CODE_LIGHT_NFC_HOLD',
      );
      expect(noCodeHint('on', 'ios', true)).toBe('SCAN_NO_CODE_LIGHT_NFC_READ');
      expect(noCodeHint('none', 'ios', true)).toBe('SCAN_NO_CODE_LIGHT');
    });

    it('leaves out the light where the camera has none', () => {
      expect(noCodeHint('on', 'android', false)).toBe('SCAN_NO_CODE_NFC_HOLD');
      expect(noCodeHint('on', 'ios', false)).toBe('SCAN_NO_CODE_NFC_READ');
      expect(noCodeHint('none', 'android', false)).toBe('SCAN_NO_CODE');
    });
  });

  describe('tagOutcome', () => {
    it('hands over the link of a tag of the app', () => {
      expect(
        tagOutcome({ ndefMessage: [uriRecord(TAG_LINK)], techTypes: [] }),
      ).toEqual({ link: TAG_LINK });
    });

    it('calls a tag with another content foreign', () => {
      expect(
        tagOutcome({ ndefMessage: [uriRecord('https://example.com')] }),
      ).toBe('foreign');
      expect(tagOutcome({ ndefMessage: [] })).toBe('foreign');
      // A blank tag that is not NDEF yet, or a card.
      expect(
        tagOutcome({ techTypes: ['android.nfc.tech.NdefFormatable'] }),
      ).toBe('foreign');
    });

    it('asks to hold still when an NDEF tag left before it was read', () => {
      expect(
        tagOutcome({
          ndefMessage: null,
          techTypes: ['android.nfc.tech.NfcA', 'android.nfc.tech.Ndef'],
        }),
      ).toBe('notRead');
    });
  });

  describe('typedCodeLink', () => {
    it('asks for a code when the field is empty', () => {
      expect(typedCodeLink('  ')).toEqual({ error: 'SCAN_CODE_EMPTY' });
    });

    it('takes the links the scan takes', () => {
      for (const link of [
        'https://beanconqueror.com/?qr=e7ada0a6',
        'https://roaster.example/bean?qr=e7ada0a6',
        TAG_LINK,
        'beanconqueror://ADD_BEAN_ONLINE?id=1',
        'https://beanconqueror.com/app/roaster/bean.html?id=e7ada0a6',
      ]) {
        expect(typedCodeLink(` ${link} `)).toEqual({ link });
      }
    });

    it('makes the link of the roaster from its 8 characters', () => {
      expect(typedCodeLink('b41c 09f2')).toEqual({
        link: 'https://beanconqueror.com/?qr=b41c09f2',
      });
      expect(typedCodeLink('E7ADA0A6')).toEqual({
        link: 'https://beanconqueror.com/?qr=E7ADA0A6',
      });
    });

    it('refuses anything else', () => {
      for (const text of [
        'hello',
        'b41c09f',
        'https://example.com/shop',
        'https://shop.example/print/flyer',
        'beanconqueror://',
        'https://beanconqueror.com/app/',
      ]) {
        expect(typedCodeLink(text)).toEqual({ error: 'SCAN_CODE_UNKNOWN' });
      }
    });
  });

  describe('nfcWrittenHint', () => {
    it('tells phones that read tags without the app open', () => {
      expect(nfcWrittenHint('android', 'Pixel 2 XL')).toBe(
        'NFC_WRITTEN_OPENS_APP',
      );
      // iPhone XS, XR and later read tags in the background.
      for (const model of ['iPhone11,2', 'iPhone11,8', 'iPhone17,3']) {
        expect(nfcWrittenHint('ios', model)).toBe('NFC_WRITTEN_OPENS_APP');
      }
    });

    it('sends older iPhones to "Scan pack"', () => {
      for (const model of ['iPhone10,6', 'iPhone9,1', 'iPad13,1', '']) {
        expect(nfcWrittenHint('ios', model)).toBe('NFC_WRITTEN_OPEN_SCAN');
      }
    });
  });

  describe('nfcWriteProblem', () => {
    it('says in words why a tag was not written', () => {
      expect(
        nfcWriteProblem(
          'Tag capacity is insufficient for the provided message.',
        ),
      ).toBe('NFC_WRITE_TOO_SMALL');
      expect(nfcWriteProblem('Tag is read only.')).toBe('NFC_WRITE_READ_ONLY');
      expect(nfcWriteProblem('timeout')).toBe('NFC_WRITE_NO_TAG');
      expect(nfcWriteProblem('NFC is currently disabled.')).toBe(
        'NFC_WRITE_OFF',
      );
      expect(nfcWriteProblem('Tag connection lost.')).toBe('NFC_WRITE_FAILED');
    });

    it('says nothing when the user closed the sheet', () => {
      expect(nfcWriteProblem('cancelled')).toBeUndefined();
    });
  });

  describe('read errors of the camera', () => {
    it('lets a short burst pass, e.g. while the code reader is still downloading', () => {
      let errors = readErrorsAt(undefined, 0);
      errors = readErrorsAt(errors, 300);
      errors = readErrorsAt(errors, 600);

      expect(cannotReadCodes(errors)).toBeFalse();
    });

    it('gives up when errors keep coming', () => {
      let errors = readErrorsAt(undefined, 0);
      for (let at = 300; at <= CANNOT_READ_AFTER_MS + 300; at += 300) {
        errors = readErrorsAt(errors, at);
      }

      expect(cannotReadCodes(errors)).toBeTrue();
    });

    it('starts again after a pause without errors', () => {
      let errors = readErrorsAt(undefined, 0);
      errors = readErrorsAt(errors, 300);
      errors = readErrorsAt(errors, 60_000);
      errors = readErrorsAt(errors, 60_300);

      expect(cannotReadCodes(errors)).toBeFalse();
    });
  });

  describe('codeFound', () => {
    const names = new Map([['3E95E1', 'Kiambu AA']]);
    const nameOf = (code: string) => names.get(code);

    it('loads the roaster data of a roaster code', () => {
      expect(
        codeFound('https://beanconqueror.com/?qr=e7ada0a6', nameOf),
      ).toEqual({ key: 'SCAN_CODE_FOUND_ROASTER' });
      expect(
        codeFound('https://beanconqueror.com/bean.html?id=e7ada0a6', nameOf),
      ).toEqual({ key: 'SCAN_CODE_FOUND_ROASTER' });
    });

    it('names the bean of a tin code or tag', () => {
      expect(codeFound(TAG_LINK, nameOf)).toEqual({
        key: 'SCAN_CODE_FOUND_BEAN',
        name: 'Kiambu AA',
      });
      expect(
        codeFound('beanconqueror://int/bean/3E95E1/DETAIL', nameOf),
      ).toEqual({ key: 'SCAN_CODE_FOUND_BEAN', name: 'Kiambu AA' });
    });

    it('says only "Code found" where the bean is not known', () => {
      expect(
        codeFound('beanconqueror://int/bean/NOPE01/START_BREW', nameOf),
      ).toEqual({ key: 'SCAN_CODE_FOUND' });
      expect(
        codeFound('https://beanconqueror.com/?shareUserBean0=abc', nameOf),
      ).toEqual({ key: 'SCAN_CODE_FOUND' });
    });
  });
});
