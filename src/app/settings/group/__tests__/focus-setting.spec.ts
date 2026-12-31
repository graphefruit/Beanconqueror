import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import {
  focusControl,
  focusSetting,
  JUMP_MARK_MS,
  JUMP_TARGET_CLASS,
} from '../focus-setting';

describe('focusSetting', () => {
  let root: HTMLElement;

  beforeEach(() => {
    runFramesAtOnce();
    root = document.createElement('div');
    document.body.append(root);
  });

  afterEach(() => {
    root.remove();
    document.scrollingElement?.scrollTo(0, 0);
  });

  it('finds nothing for a setting the page does not show', async () => {
    root.innerHTML = '<button id="other">Other</button>';
    expect(await focusSetting(root, 'scale.tareOnOpen')).toBeUndefined();
  });

  it('marks the row of the control for a while', async () => {
    jasmine.clock().install();
    try {
      root.innerHTML =
        '<ion-item><button id="brew.wakeLock">Keep display on</button></ion-item>';
      const control = await focusSetting(root, 'brew.wakeLock');
      expect(control).toBe(root.querySelector('button'));
      const row = root.querySelector('ion-item');
      expect(row.classList).toContain(JUMP_TARGET_CLASS);
      jasmine.clock().tick(JUMP_MARK_MS);
      expect(row.classList).not.toContain(JUMP_TARGET_CLASS);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('focuses a control that takes focus itself', async () => {
    root.innerHTML = '<button id="brew.wakeLock">Keep display on</button>';
    const control = await focusSetting(root, 'brew.wakeLock');
    expect(document.activeElement).toBe(control);
  });

  it('focuses the control inside a host that does not take focus', async () => {
    root.innerHTML =
      '<div id="data.import"><span>Import</span><button>Import</button></div>';
    await focusSetting(root, 'data.import');
    expect(document.activeElement).toBe(root.querySelector('button'));
    // Without a row the host itself is marked.
    expect(root.querySelector('div').classList).toContain(JUMP_TARGET_CLASS);
  });

  it('waits for an Ionic control to render, then uses its focus method', async () => {
    root.innerHTML = '<span id="general.language"></span>';
    const control = root.querySelector('span') as HTMLElement & {
      setFocus?: () => Promise<void>;
      componentOnReady?: () => Promise<unknown>;
    };
    const order: string[] = [];
    control.componentOnReady = () => {
      order.push('ready');
      return Promise.resolve();
    };
    control.setFocus = () => {
      order.push('focus');
      return Promise.resolve();
    };
    await focusSetting(root, 'general.language');
    expect(order).toEqual(['ready', 'focus']);
  });

  it('opens the folded part that holds the control', async () => {
    root.innerHTML = `
      <ion-accordion-group>
        <ion-accordion value="weight">
          <ion-item slot="header" id="graph.colorWeight" tabindex="0">Weight</ion-item>
        </ion-accordion>
      </ion-accordion-group>`;
    const group = root.querySelector('ion-accordion-group') as HTMLElement & {
      value?: string;
    };
    const accordion = root.querySelector('ion-accordion') as HTMLElement & {
      value?: string;
    };
    accordion.value = 'weight';
    await focusSetting(root, 'graph.colorWeight');
    expect(group.value).toBe('weight');
  });

  it('offers the focus to a text field until it takes it', async () => {
    root.innerHTML = '<span><input disabled /></span>';
    const input = root.querySelector('input');
    const control = root.querySelector('span') as HTMLElement & {
      getInputElement?: () => Promise<HTMLElement>;
    };
    control.getInputElement = () => Promise.resolve(input);
    // The native field takes no focus in the first frame, as on Android.
    requestAnimationFrame(() => (input.disabled = false));

    await focusControl(control);

    expect(document.activeElement).toBe(input);
  });
});
