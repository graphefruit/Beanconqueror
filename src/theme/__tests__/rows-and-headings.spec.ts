import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

/** A page and a flat sheet of settings with the styles of the app. */
@Component({
  selector: 'test-host',
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../../app/app.scss', '../_bq-blocks.scss'],
  template: ``,
})
class HostComponent {}

describe('a card of rows and the heading above it', () => {
  async function show(markup: string): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.innerHTML = markup;
    // What lies in an element of Ionic has a style once that has rendered its slot.
    const parts = [...host.querySelectorAll('*')];
    for (
      let frame = 0;
      frame < 60 && parts.some((part) => !getComputedStyle(part).display);
      frame++
    ) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    return host;
  }

  afterEach(() =>
    document.documentElement.classList.remove('ion-palette-dark'),
  );

  for (const dark of [false, true]) {
    it(`shows a switch that is on in red on a page and in a sheet (${dark ? 'dark' : 'light'})`, async () => {
      document.documentElement.classList.toggle('ion-palette-dark', dark);
      const rows =
        '<ion-list class="bq-rows"><ion-item><ion-toggle></ion-toggle></ion-item></ion-list>';
      const host = await show(
        `${rows}<ion-modal class="bq-sheet bq-sheet--flat" style="display: block">${rows}</ion-modal>`,
      );

      const seen = [...host.querySelectorAll('ion-toggle')].map((toggle) => {
        const style = getComputedStyle(toggle);
        return [
          style.getPropertyValue('--track-background-checked').trim(),
          style.getPropertyValue('--handle-background-checked').trim(),
        ];
      });
      expect(seen).toEqual([
        ['#c73545', '#ffffff'],
        ['#c73545', '#ffffff'],
      ]);
    });
  }

  it('sets the heading larger and stronger than the names it leads, in full ink', async () => {
    const host = await show(
      '<h2 class="bq-section-title">Devices</h2><ion-list class="bq-rows"><ion-item><ion-label>Scale</ion-label></ion-item></ion-list>',
    );
    const heading = getComputedStyle(host.querySelector('h2'));

    expect(heading.fontSize).toBe('18px');
    expect(heading.fontWeight).toBe('650');
    expect(heading.color).toBe('rgb(33, 25, 20)');
    expect(parseFloat(heading.fontSize)).toBeGreaterThan(
      parseFloat(getComputedStyle(host.querySelector('ion-label')).fontSize),
    );
  });

  it('keeps the order of the headings at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const host = await show(
      ['page-title', 'section', 'state-head', 'form-head']
        .map((name) => `<b style="font-size: var(--bq-type-${name})"></b>`)
        .join(''),
    );
    const sizes = [...host.querySelectorAll('b')].map(
      (part) => getComputedStyle(part).fontSize,
    );
    document.documentElement.style.fontSize = '';

    expect(sizes).toEqual(['32px', '30px', '28px', '26px']);
  });

  it('starts the title of a tab at the edge of the cards below, as strong as that of a list', async () => {
    const host = await show(
      '<ion-toolbar class="bq-head bq-head--main"><ion-title>Profile</ion-title></ion-toolbar>',
    );
    const title = getComputedStyle(host.querySelector('ion-title'));

    expect(title.fontSize).toBe('28px');
    expect(title.fontWeight).toBe('600');
    expect(title.paddingInlineStart).toBe('0px');
    expect(
      getComputedStyle(host.querySelector('ion-toolbar'))
        .getPropertyValue('--padding-start')
        .trim(),
    ).toBe('16px');
  });
});
