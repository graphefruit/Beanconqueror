import { tap } from '../tap';

describe('tap', () => {
  let host: HTMLElement;
  let tapped: string[];

  beforeEach(() => {
    tapped = [];
    host = document.createElement('div');
    for (const name of ['Save as a copy', 'Save', 'Done 0:24']) {
      const button = document.createElement('button');
      button.ariaLabel = name;
      button.addEventListener('click', () => tapped.push(name));
      host.append(button);
    }
  });

  it('takes the button with the whole name before one that goes on after it', () => {
    tap(host, 'Save');

    expect(tapped).toEqual(['Save']);
  });

  it('finds a button without the value that follows its name', () => {
    tap(host, 'Done');

    expect(tapped).toEqual(['Done 0:24']);
  });

  it('names the buttons there are when none has the name', () => {
    expect(() => tap(host, 'Reset')).toThrowError(
      'There is no button "Reset", only Save as a copy, Save, Done 0:24',
    );
  });

  for (const kind of ['button', 'ion-button'] as const) {
    it(`takes no button that is disabled: ${kind}`, () => {
      const button = document.createElement(kind);
      button.ariaLabel = 'Start';
      button.disabled = true;
      button.addEventListener('click', () => tapped.push('Start'));
      host.append(button);

      expect(() => tap(host, 'Start')).toThrowError(
        'The button "Start" is disabled',
      );
      expect(tapped).toEqual([]);
    });
  }
});
