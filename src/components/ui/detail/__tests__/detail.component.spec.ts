import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DetailBarComponent } from '../detail-bar.component';
import { DetailGroupComponent } from '../detail-group.component';
import { DetailHeadComponent } from '../detail-head.component';

@Component({
  imports: [DetailBarComponent, DetailGroupComponent, DetailHeadComponent],
  template: `
    <app-detail-bar
      title="Brew"
      name="Kiambu AA"
      editLabel="BREW_DETAIL_EDIT"
      (edit)="edits = edits + 1"
    />
    <div [style.width.px]="width()">
      <app-detail-head
        [name]="name()"
        [lines]="[['The Barn', 'Day 16']]"
        [link]="true"
        (opened)="opened = opened + 1"
      >
        <span bqLead class="tile" style="display: block; width: 40px"></span>
      </app-detail-head>
    </div>
    <app-detail-group heading="Recipe"><p>values</p></app-detail-group>
  `,
})
class HostComponent {
  public readonly width = signal(360);
  public readonly name = signal('Kiambu AA');
  public edits = 0;
  public opened = 0;
}

@Component({
  imports: [DetailBarComponent],
  template: `
    <div [style.width.px]="width()">
      <app-detail-bar
        [title]="title()"
        name="Nano"
        editLabel="BREW_DETAIL_EDIT"
      />
    </div>
  `,
})
class BarHostComponent {
  public readonly width = signal(400);
  public readonly title = signal('Bean');
}

describe('detail building blocks', () => {
  beforeEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { BREW_DETAIL_EDIT: 'Edit brew' });
    translate.use('en');
  });

  it('names the bar by the kind of entry and reports Edit', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const bar = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-bar',
    );

    const title = bar.querySelector('[role="heading"]');
    expect([
      title.textContent.trim(),
      title.getAttribute('aria-level'),
    ]).toEqual(['Brew', '1']);
    const edit = bar.querySelector<HTMLElement>('.edit');
    // Its name with the object is checked in the details that use it.
    edit.click();
    expect(fixture.componentInstance.edits).toBe(1);
  });

  it('keeps only the pencil of Edit where the title would be cut, and the word again once it fits', async () => {
    const fixture = TestBed.createComponent(BarHostComponent);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      BACK: 'Zurück',
      EDIT: 'Bearbeiten',
      BREW_DETAIL_EDIT: 'Bearbeiten',
    });
    translate.use('de');
    const bar = () =>
      (fixture.nativeElement as HTMLElement).querySelector('app-detail-bar');
    const settle = async () => {
      for (let frame = 0; frame < 3; frame++) {
        await fixture.whenStable();
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await fixture.whenStable();
    };
    // The unit tests do not lay out Ionic's toolbar: its title box is set
    // here as it keeps one line between the buttons.
    const box = bar().querySelector<HTMLElement>('ion-title');
    box.style.cssText = 'display:block;width:120px;white-space:nowrap';
    await settle();
    expect(bar().classList).not.toContain('squeezed');

    fixture.componentInstance.title.set('Röstmaschinenzubehör');
    await settle();
    expect(bar().classList).toContain('squeezed');
    expect(getComputedStyle(bar().querySelector('.edit .word')).display).toBe(
      'none',
    );

    // Without the word the title has its room: a short one fits with it.
    box.style.width = '200px';
    fixture.componentInstance.title.set('Bean');
    await settle();
    expect(bar().classList).not.toContain('squeezed');
    translate.use('en');
  });

  it('makes the name a heading that opens what it names, its lines in parts', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );

    const button = head.querySelector<HTMLButtonElement>('h2 button');
    // Exactly the name: the arrow adds nothing to read or to find it by.
    expect(button.textContent).toBe('Kiambu AA');
    button.click();
    expect(fixture.componentInstance.opened).toBe(1);
    expect(head.querySelector('p.lines').textContent).toContain('The Barn');
    expect(head.classList).not.toContain('bare');
  });

  it('lets the picture go where a word of the name does not fit beside it', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.width.set(120);
    fixture.componentInstance.name.set('Ausserordentlichkeitsmischung');
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-detail-head')
        .classList,
    ).toContain('bare');
  });

  it('keeps the arrow of a linked name with its last word, the picture going where both do not fit beside it', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.name.set('Daterra Sweet Collection');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const head = root.querySelector('app-detail-head');
    const name = () => head.querySelector<HTMLElement>('h2');
    const words = () => [...head.querySelectorAll<HTMLElement>('.word')];
    // The head is measured again once its new width is observed, after
    // the layout of the next frame.
    const settle = async () => {
      for (let frame = 0; frame < 2; frame++) {
        await fixture.whenStable();
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await fixture.whenStable();
    };
    // The last word alone just fits its column beside the picture, the
    // arrow after it does not.
    const text = document.createRange();
    text.selectNodeContents(words().at(-1).firstChild);
    const lastWord = text.getBoundingClientRect().width;
    const around =
      head.getBoundingClientRect().width - name().getBoundingClientRect().width;
    fixture.componentInstance.width.set(Math.ceil(lastWord + around + 2));
    await settle();

    // The arrow is drawn at the end of the last word, in its one line.
    const last = words().at(-1);
    text.selectNodeContents(last.firstChild);
    const word = text.getBoundingClientRect();
    for (const box of last.getClientRects()) {
      expect(box.top).toBeCloseTo(word.top, 0);
    }
    expect(last.getBoundingClientRect().right).toBeGreaterThan(word.right + 5);
    expect(last.textContent).toBe('Collection');
    expect(head.classList).toContain('bare');
  });

  it('names a group by its heading', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const section = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-group section',
    );

    const heading = section.querySelector('h3');
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent).toBe('Recipe');
  });
});
