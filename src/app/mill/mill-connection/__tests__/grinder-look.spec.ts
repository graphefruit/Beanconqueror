import { Component, Type, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { IMill } from '../../../../interfaces/mill/iMill';
import { GrinderWizardComponent } from '../grinder-wizard.component';
import { GrinderPage } from '../grinder.page';
import {
  grinderDevice,
  GrinderScreen,
  ID,
  MOTTO,
  NAME,
} from './grinder-screen';

/** Brings the tokens and blocks of the app, as the measures are what counts. */
@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../theme/_outline-pill.scss',
  ],
  template: '',
})
class LookComponent {}

const WIDTH = 320;
const LONG: Partial<IMill> = {
  name: 'Grandmothers old coffee grinder from the attic with a wooden drawer',
};
const LONG_DEVICE = 'Gemeinschaftskaffeemühlenbluetoothgerät of the kitchen';
const WITH_DEVICE: Partial<IMill> = {
  connectedMillDevice: grinderDevice({ label: LONG_DEVICE }),
};

describe('The screens of a grinder at 320 with text of 200 %', () => {
  let screen: GrinderScreen;

  beforeEach(() => {
    document.documentElement.style.fontSize = '32px';
    refreshTextScale(document);
    screen = new GrinderScreen();
    screen.radio.around.set(ID, NAME);
  });

  afterEach(async () => {
    await screen.end();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  const show = async (
    component: Type<unknown>,
    changed: Partial<IMill> = {},
  ) => {
    await screen.start({ [MOTTO]: { ...LONG, ...changed } });
    // Its words are longer than the English ones.
    TestBed.inject(TranslateService).setTranslation('en', de);
    TestBed.createComponent(LookComponent);
    await screen.show(component, { uuid: MOTTO });
    screen.element.style.cssText = `position: fixed; inset: 0 auto 0 0; width: ${WIDTH}px`;
    document.body.append(screen.element);
    await screen.until(
      () =>
        !!screen.element.querySelector('ion-content').shadowRoot
          ?.childElementCount,
    );
  };
  /** The words that reach over an edge of the screen. */
  const cutOff = () => {
    const words = document.createTreeWalker(
      screen.element,
      NodeFilter.SHOW_TEXT,
    );
    const cut: string[] = [];
    while (words.nextNode()) {
      const { currentNode: node } = words;
      const isShown =
        node.textContent.trim() !== '' &&
        !node.parentElement.closest('.visually-hidden, .running');
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, right } = range.getBoundingClientRect();
      if (isShown && (left < -0.5 || right > WIDTH + 0.5)) {
        cut.push(node.textContent.trim());
      }
    }
    return cut;
  };
  const widthOf = (part: string) =>
    screen.element.querySelector(part).getBoundingClientRect().width;

  it('keep a long name of the grinder and its device on the page of its connection', async () => {
    await show(GrinderPage, WITH_DEVICE);
    expect(screen.shows(LONG_DEVICE)).toBeTrue();
    expect(widthOf('.page')).toBe(WIDTH);
    expect(cutOff()).toEqual([]);

    await screen.press(de.CONNECT);
    await screen.press(de.GRINDER.TROUBLE);
    expect(screen.shows(de.GRINDER.TIP_AGAIN)).toBeTrue();
    expect(cutOff()).toEqual([]);
  });

  it('keep a long name in each step of connecting it', async () => {
    await show(GrinderWizardComponent);
    expect(cutOff()).toEqual([]);
    await screen.press('Bookoo Motto 80');
    expect(screen.shows(NAME)).toBeTrue();
    expect(cutOff()).toEqual([]);
    await screen.press(NAME);
    expect(screen.shows(de.GRINDER.MODEL_QUESTION)).toBeTrue();
    expect(cutOff()).toEqual([]);
  });

  it('name the way to the log as strongly as the other rows, and its state less so', async () => {
    await show(GrinderPage, WITH_DEVICE);
    await screen.press(de.GRINDER.TROUBLE);
    const weights = ['ion-label', 'ion-label p'].map(
      (part) =>
        getComputedStyle(
          screen.element.querySelector(`app-device-log-link ${part}`),
        ).fontWeight,
    );
    expect(weights).toEqual(['500', '400']);
  });

  it('start every card of the connection on one line', async () => {
    await show(GrinderPage, WITH_DEVICE);
    const [sync, trouble] = ['.bq-section-head span', '.trouble .text'].map(
      (part) => {
        const range = document.createRange();
        range.selectNodeContents(screen.element.querySelector(part));
        return range.getBoundingClientRect().left;
      },
    );
    expect(trouble).toBeCloseTo(sync, 0);
  });
});
