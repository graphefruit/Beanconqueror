import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { HEADING_OFFSET } from '../../../../app/settings/group/section-title.component';
import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DetailBarComponent } from '../detail-bar.component';
import { DetailGroupComponent } from '../detail-group.component';
import { DetailHeadComponent } from '../detail-head.component';

@Component({
  imports: [DetailBarComponent, DetailGroupComponent, DetailHeadComponent],
  template: `
    <app-detail-bar
      title="Brew"
      [inPane]="inPane()"
      name="Kiambu AA"
      [editLabel]="editLabel()"
      (edit)="edits = edits + 1"
    />
    <div [style.width.px]="width()">
      <app-detail-head
        [name]="name()"
        [typing]="typing()"
        [quiet]="quiet()"
        [ofForm]="ofForm()"
        [lines]="lines"
      >
        <span bqLead class="tile" style="display: block; width: 40px"></span>
        <span bqRating class="stars">★ 4</span>
        <button bqMarks type="button" class="heart">Favourite</button>
      </app-detail-head>
    </div>
    <app-detail-group heading="Recipe"
      ><button bqAction type="button" class="manage">Manage</button>
      <p>values</p></app-detail-group
    >
  `,
})
class HostComponent {
  public readonly editLabel = signal<string>('BREW_DETAIL_EDIT');
  public readonly inPane = signal(false);
  public readonly width = signal(360);
  public readonly name = signal('Kiambu AA');
  public readonly typing = signal(false);
  public readonly quiet = signal(false);
  public readonly ofForm = signal(false);
  public readonly lines = [
    ['The Barn', { text: 'Frozen', sign: 'frozen' as const }],
  ];
  public edits = 0;
}

/** A picture that opens the photos of its entry. */
@Component({
  imports: [DetailHeadComponent],
  template: `<app-detail-head name="DF64">
    <button bqLead type="button">Photos</button>
  </app-detail-head>`,
})
class PhotoHostComponent {}

/** The bar in the header of a page, the head of the entry in its content. */
@Component({
  imports: [DetailBarComponent, DetailHeadComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <section>
      <ion-header>
        <app-detail-bar
          title="Bean"
          name="Kiambu AA"
          editLabel="BREW_DETAIL_EDIT"
        />
      </ion-header>
      <ion-content><app-detail-head name="Kiambu AA" /></ion-content>
    </section>
  `,
})
class PageHostComponent {}

@Component({
  imports: [DetailHeadComponent],
  providers: [{ provide: HEADING_OFFSET, useValue: 1 }],
  template: `<app-detail-head name="Kiambu AA" /><app-detail-head
      name="Acaia Lunar"
      [level]="3"
    />`,
})
class PaneHostComponent {}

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

    expect(bar.querySelector('h1').textContent.trim()).toBe('Brew');
    const edit = bar.querySelector<HTMLElement>('.edit');
    // Its name with the object is checked in the details that use it.
    edit.click();
    expect(fixture.componentInstance.edits).toBe(1);

    // A page of several entries edits none of them.
    fixture.componentInstance.editLabel.set(undefined);
    await fixture.whenStable();
    expect(bar.querySelector('.edit')).toBeNull();
    expect(bar.querySelector('.more')).not.toBeNull();
  });

  it('leaves the heading of the page to the list where it stands beside one', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const bar = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-bar',
    );
    expect(bar.querySelector('h1')).not.toBeNull();

    fixture.componentInstance.inPane.set(true);
    await fixture.whenStable();
    expect(bar.querySelector('h1')).toBeNull();
    expect(bar.querySelector('h2').textContent.trim()).toBe('Brew');
    expect(bar.querySelector('.back')).toBeNull();
  });

  it('puts the name in the place of the title once the head has rolled away, and leads back up from it', async () => {
    let report: (inSight: boolean) => void;
    spyOn(window, 'IntersectionObserver').and.callFake(
      class {
        public constructor(callback: IntersectionObserverCallback) {
          report = (isIntersecting) =>
            callback(
              [{ isIntersecting } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
        public observe(): void {
          // What is in sight comes from the test.
        }
        public disconnect(): void {
          // Nothing to stop.
        }
      } as unknown as (
        callback: IntersectionObserverCallback,
      ) => IntersectionObserver,
    );
    const fixture = TestBed.createComponent(PageHostComponent);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const titles = page.querySelector('.titles');
    const running = page.querySelector<HTMLElement>('.running');
    expect(titles.classList).not.toContain('rolled');

    report(false);
    await fixture.whenStable();
    expect(titles.classList).toContain('rolled');
    expect(running.textContent.trim()).toBe('Kiambu AA');
    expect(running.getAttribute('aria-hidden')).toBe('true');

    const content = page.querySelector('ion-content') as HTMLElement & {
      scrollToTop: (duration?: number) => Promise<void>;
    };
    content.scrollToTop = jasmine.createSpy('scrollToTop').and.resolveTo();
    running.click();
    expect(content.scrollToTop).toHaveBeenCalledOnceWith(0);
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

  it('heads the detail beside a list with its name, and only a page with a title above it one level lower', async () => {
    const fixture = TestBed.createComponent(PaneHostComponent);
    await fixture.whenStable();
    const names = (fixture.nativeElement as HTMLElement).querySelectorAll(
      'app-detail-head .name',
    );

    expect(
      [...names].map((name) => [name.tagName, name.textContent.trim()]),
    ).toEqual([
      ['H2', 'Kiambu AA'],
      ['H3', 'Acaia Lunar'],
    ]);
  });

  it('has no heading in a form, and a name that stands in for one is quiet', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const name = (fixture.nativeElement as HTMLElement).querySelector('h2');
    const head = name.closest<HTMLElement>('app-detail-head');
    head.style.setProperty('--bq-text-primary', 'rgb(1, 2, 3)');
    head.style.setProperty('--bq-text-secondary', 'rgb(4, 5, 6)');
    const look = () => {
      const { color, fontWeight } = getComputedStyle(name);
      return [name.getAttribute('role'), color, fontWeight];
    };
    expect(look()).toEqual([null, 'rgb(1, 2, 3)', '600']);

    fixture.componentInstance.ofForm.set(true);
    fixture.componentInstance.quiet.set(true);
    await fixture.whenStable();

    expect(look()).toEqual(['presentation', 'rgb(4, 5, 6)', '500']);
  });

  it('keeps no place for marks that there are none of', async () => {
    const fixture = TestBed.createComponent(PageHostComponent);
    await fixture.whenStable();
    const marks = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head .marks',
    );

    expect(getComputedStyle(marks).display).toBe('none');
    marks.append('5');
    expect(getComputedStyle(marks).display).toBe('flex');
  });

  it('breaks a long word of a head without a picture with a hyphen, and keeps a state with its sign together', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.nativeElement as HTMLElement;
    fixture.componentInstance.name.set('Rohrzuckerkaffeespezialitätenmischung');
    await fixture.whenStable();
    const head = host.querySelector('app-detail-head');

    expect(head.classList).toContain('bare');
    expect(getComputedStyle(head.querySelector('.word')).hyphens).toBe('auto');
    const [plain, signed] = [...head.querySelectorAll('.part')];
    expect(getComputedStyle(plain).display).toBe('inline');
    expect(getComputedStyle(signed).display).toBe('inline-block');
  });

  it('lies on the dark ground with its rating below the lines, read after them, and the sign of a state', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );

    expect(head.classList).toContain('bq-on-head');
    expect(
      [...head.querySelectorAll('h2, .lines, .stars, .heart')].map(
        (part) => part.classList[0],
      ),
    ).toEqual(['name', 'lines', 'stars', 'heart']);
    const state = head.querySelector('app-card-sign');
    expect(state.getAttribute('aria-hidden')).toBe('true');
    expect(state.parentElement.textContent.trim()).toBe('Frozen');
  });

  it('keeps its height while the name is typed, and wraps it afterwards', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-head',
    );
    const host = fixture.componentInstance;
    const height = async (name: string) => {
      host.name.set(name);
      await fixture.whenStable();
      return head.getBoundingClientRect().height;
    };
    const long = 'Ethiopia Gesha Village Lot 74 Anaerobic Natural';
    host.width.set(260);
    host.typing.set(true);

    expect(await height(long)).toBe(await height('K'));
    host.typing.set(false);
    expect(await height(long)).toBeGreaterThan(await height('K'));
  });

  it('makes a long name smaller in a form only, where its line is as high while typed', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.componentInstance;
    await fixture.whenStable();
    const name = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('app-detail-head .name');
    const look = async (text: string, inForm: boolean, typing = false) => {
      host.name.set(text);
      host.ofForm.set(inForm);
      host.typing.set(typing);
      await fixture.whenStable();
      return {
        size: getComputedStyle(name).fontSize,
        height: name.offsetHeight,
      };
    };
    const long = 'Ethiopia Gesha Village Lot 74';
    name.style.setProperty('--bq-type-detail-name', '22px');

    expect((await look(long.slice(0, 28), true)).size).toBe('22px');
    expect((await look(long, false)).size).toBe('22px');
    expect((await look(long, true)).size).toBe('18px');
    expect((await look(long, true, true)).height).toBe(
      (await look('K', true, true)).height,
    );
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
    expect(heading.textContent.trim()).toBe('Recipe');
  });

  it('holds a key for the whole group at the end of its heading, which goes below it where both do not fit', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const group = element.querySelector<HTMLElement>('app-detail-group');
    const [heading, key] = ['h3', '.manage'].map((part) =>
      group.querySelector<HTMLElement>(part),
    );
    document.body.append(element);
    group.style.width = '320px';
    expect(heading.contains(key)).toBeFalse();
    expect(key.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      heading.getBoundingClientRect().right,
    );

    group.style.width = '90px';
    expect(key.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      heading.getBoundingClientRect().bottom,
    );
    element.remove();
  });

  it('keeps the lines below the name in their order, and tells once it has rolled away', async () => {
    const fixture = TestBed.createComponent(DetailHeadComponent);
    fixture.componentRef.setInput('name', 'Move 2');
    fixture.componentRef.setInput('lines', [['Office'], ['Bluetooth']]);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const tops = [...element.querySelectorAll('h2, p')].map(
      (line) => line.getBoundingClientRect().top,
    );
    expect(tops.length).toBe(3);
    expect([...tops].sort((one, other) => one - other)).toEqual(tops);
    expect(fixture.componentInstance.rolled()).toBeDefined();
  });

  it('wraps a part of a line below the name that is longer than the line', async () => {
    const fixture = TestBed.createComponent(DetailHeadComponent);
    const element = fixture.nativeElement as HTMLElement;
    element.style.width = '320px';
    fixture.componentRef.setInput('name', 'Meticulous');
    fixture.componentRef.setInput('lines', [
      ['for the espresso machine in the holiday home by the sea, upstairs'],
    ]);
    await fixture.whenStable();
    const part = element.querySelector('.part');

    expect(element.classList).not.toContain('bare');
    expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(
      element.getBoundingClientRect().right,
    );
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
  });

  it('puts a sign before the heading of a group, which still is its name', async () => {
    const fixture = TestBed.createComponent(DetailGroupComponent);
    fixture.componentRef.setInput('heading', 'Nearby');
    fixture.componentRef.setInput('icon', 'bluetooth-outline');
    fixture.componentRef.setInput('rows', true);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h3').textContent.trim()).toBe('Nearby');
    expect(
      element.querySelector('h3 ion-icon').getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('takes the level its page gives the heading of a group, and a line below it only where rows follow at once', async () => {
    const fixture = TestBed.createComponent(DetailGroupComponent);
    const element = fixture.nativeElement as HTMLElement;
    element.style.setProperty('--bq-card-line', 'gray');
    const line = (level: string) =>
      getComputedStyle(element.querySelector(level)).borderBottomWidth;
    fixture.componentRef.setInput('heading', 'Burrs');
    fixture.componentRef.setInput('headingLevel', 2);
    fixture.componentRef.setInput('rows', true);
    await fixture.whenStable();
    expect(line('h2')).toBe('1px');

    fixture.componentRef.setInput('lined', false);
    await fixture.whenStable();
    expect(line('h2')).toBe('0px');
  });

  it('lets a button in the place of the picture be found by a screen reader', async () => {
    const fixture = TestBed.createComponent(PhotoHostComponent);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    expect(button.closest('[aria-hidden="true"]')).toBeNull();
  });
});
