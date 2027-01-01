import { Component, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DeviceConnection } from '../../../../stores/settings/device-rules';
import { HEADING_OFFSET } from '../../../settings/group/section-title.component';
import { DeviceHeadComponent, DeviceKey } from '../device-head.component';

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

interface Look {
  readonly state: DeviceConnection;
  readonly word: string;
  readonly first: DeviceKey;
  readonly second?: string;
}

const LOOKS: Record<string, Look> = {
  connected: {
    state: 'connected',
    word: 'verbunden',
    first: { label: 'Trennen' },
    second: 'Gerät wechseln',
  },
  'not connected': {
    state: 'saved',
    word: 'nicht verbunden',
    first: { label: 'Verbinden' },
    second: 'Gerät wechseln',
  },
  searching: {
    state: 'saved',
    word: 'sucht …',
    first: { label: 'Verbinden', isBusy: true },
    second: 'Gerät wechseln',
  },
  unreachable: {
    state: 'saved',
    word: 'nicht erreichbar',
    first: { label: 'Erneut suchen', isMain: true },
    second: 'Gerät wechseln',
  },
  'Bluetooth off': {
    state: 'saved',
    word: 'Bluetooth ist aus',
    first: { label: 'Erneut suchen', isMain: true },
    second: 'Gerät wechseln',
  },
  'no access': {
    state: 'saved',
    word: 'kein Zugriff erlaubt',
    first: { label: 'Zugriff erlauben', isMain: true },
    second: 'Gerät wechseln',
  },
  'no access for good': {
    state: 'saved',
    word: 'kein Zugriff erlaubt',
    first: { label: 'Einstellungen öffnen', isMain: true },
    second: 'Gerät wechseln',
  },
  'not set up': {
    state: 'none',
    word: '',
    first: { label: 'Verbinden', isMain: true },
  },
};

describe('DeviceHeadComponent', () => {
  let fixture: ComponentFixture<DeviceHeadComponent>;
  let host: HTMLElement;

  async function show(
    look: string,
    { width = 320, name = 'Acaia Lunar' } = {},
  ): Promise<void> {
    TestBed.createComponent(LookComponent);
    fixture = TestBed.createComponent(DeviceHeadComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.cssText = `position: fixed; inset: 0 auto auto 0; width: ${width}px`;
    document.body.append(host);
    fixture.componentRef.setInput('name', name);
    fixture.componentRef.setInput('details', ['3F21', 'Akku 78 %']);
    fixture.componentRef.setInput('icon', 'beanconqueror-nodo-kitchen-scale');
    fixture.componentRef.setInput('controlId', 'devices.scale');
    await change(look);
  }

  async function change(look: string): Promise<void> {
    const { second = '', ...rest } = LOOKS[look];
    for (const [key, value] of Object.entries({ ...rest, second })) {
      fixture.componentRef.setInput(key, value);
    }
    await fixture.whenStable();
  }

  const keys = () => [...host.querySelectorAll('button')];
  const tile = () => host.querySelector<HTMLElement>('.tile');
  const lamp = () => host.querySelector<HTMLElement>('.lamp');
  const filled = (element: HTMLElement) =>
    getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)';

  afterEach(() => {
    host.remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  for (const [width, half] of [
    [320, 140],
    [390, 175],
  ] as const) {
    it(`gives each of two buttons half of ${width} and keeps them in place whatever they say`, async () => {
      await show('connected', { width });
      const { top } = keys()[0].getBoundingClientRect();

      for (const look of Object.keys(LOOKS)) {
        await change(look);
        const at = keys().map((key) => key.getBoundingClientRect());
        expect(at.map((each) => each.width))
          .withContext(look)
          .toEqual(LOOKS[look].second ? [half, half] : [2 * half + 8]);
        if (LOOKS[look].state !== 'none') {
          expect(at[0].top).withContext(look).toBe(top);
        }
        expect(at[0].height).withContext(look).toBeGreaterThanOrEqual(44);
        expect(keys()[0].scrollWidth)
          .withContext(look)
          .toBeLessThanOrEqual(keys()[0].offsetWidth);
      }
    });
  }

  it('tells its state by its ground, its dot and its word', async () => {
    await show('connected');
    const seen = [];
    for (const look of ['connected', 'not connected', 'not set up']) {
      await change(look);
      seen.push({
        ground: filled(tile()),
        edge: getComputedStyle(tile()).borderTopStyle,
        dot: lamp() && filled(lamp()),
        word: host.querySelector('app-standing .word')?.textContent,
      });
    }

    expect(seen).toEqual([
      { ground: true, edge: 'solid', dot: true, word: 'verbunden' },
      { ground: false, edge: 'solid', dot: false, word: 'nicht verbunden' },
      { ground: false, edge: 'dashed', dot: null, word: undefined },
    ]);
    expect(tile().getBoundingClientRect().width).toBe(76);
    // The word says it aloud; a picture without a name would only be in the way.
    expect(tile().querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('does nothing more on its first button while that works, but keeps it in reach', async () => {
    await show('searching');
    const pressed = jasmine.createSpy('pressed');
    fixture.componentInstance.firstPressed.subscribe(pressed);
    const [first] = keys();

    first.click();
    expect(pressed).not.toHaveBeenCalled();
    expect(first.disabled).toBeFalse();
    expect(first.getAttribute('aria-disabled')).toBe('true');

    await change('unreachable');
    first.click();
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('leaves its ground out at twice the text size and has its buttons one below the other, nothing cut', async () => {
    document.documentElement.style.fontSize = '32px';
    refreshTextScale(document);
    await show('unreachable', {
      name: 'Waage in der Büroküche neben der Siebträgermaschine',
    });

    expect(tile().getClientRects().length).toBe(0);
    const [first, second] = keys().map((key) => key.getBoundingClientRect());
    expect(second.top).toBeGreaterThan(first.bottom);
    expect(first.width).toBe(288);
    expect(host.scrollWidth).toBe(320);
  });

  it('keeps its ground beside a long name at 320, and breaks only a word wider than its column', async () => {
    await show('connected', {
      name: 'Waage in der Büroküche neben der Siebträgermaschinenwaage',
    });
    const words = [...host.querySelectorAll<HTMLElement>('.name .word')];
    const lines = (word: HTMLElement) =>
      Math.round(word.getBoundingClientRect().height / 26.4);

    expect(tile().getBoundingClientRect().width).toBe(76);
    expect(words.map((word) => [word.textContent, lines(word)])).toEqual([
      ['Waage', 1],
      ['in', 1],
      ['der', 1],
      ['Büroküche', 1],
      ['neben', 1],
      ['der', 1],
      ['Siebträgermaschinenwaage', 2],
    ]);
    expect(host.scrollWidth).toBe(320);
  });

  it('keeps the dot of its state at the first line of a word that wraps', async () => {
    await show('no access');
    const middle = () => {
      const { top, height } = lamp().getBoundingClientRect();
      return (
        top +
        height / 2 -
        host.querySelector('app-standing').getBoundingClientRect().top
      );
    };
    const onOneLine = middle();
    host.querySelector<HTMLElement>('app-standing').style.width = '90px';

    expect(
      host.querySelector('app-standing').getBoundingClientRect().height,
    ).toBeGreaterThan(40);
    expect(middle()).toBeCloseTo(onOneLine, 0);
  });

  it('names the device one level below the title of a pane', async () => {
    await show('connected');
    expect(host.querySelector('.name').tagName).toBe('H2');
    host.remove();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: HEADING_OFFSET, useValue: 1 }],
    });
    await show('connected');
    expect(host.querySelector('.name').tagName).toBe('H3');
  });
});
