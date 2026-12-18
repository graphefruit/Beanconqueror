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
      <app-detail-head [name]="name()" [lines]="[['The Barn', 'Day 16']]">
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

  it('makes the name a heading, its lines in parts', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );

    expect(head.querySelector('h2').textContent.trim()).toBe('Kiambu AA');
    expect(head.querySelector('h2 button')).toBeNull();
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
