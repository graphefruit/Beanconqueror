import { Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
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
      [inPane]="inPane()"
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
  public readonly inPane = signal(false);
  public readonly width = signal(360);
  public readonly name = signal('Kiambu AA');
  public edits = 0;
}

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
  });

  it('leaves the heading of the page to the list where it stands beside one', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const bar = (fixture.nativeElement as HTMLElement).querySelector(
      'app-detail-bar',
    );
    expect(bar.querySelector('h1').getAttribute('aria-level')).toBeNull();

    fixture.componentInstance.inPane.set(true);
    await fixture.whenStable();
    expect(bar.querySelector('h1').getAttribute('aria-level')).toBe('2');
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

  it('goes on with the dark head of the page, and tells once it has rolled away', async () => {
    const fixture = TestBed.createComponent(DetailHeadComponent);
    fixture.componentRef.setInput('name', 'Move 2');
    fixture.componentRef.setInput('dark', true);
    fixture.componentRef.setInput('lines', [['Office'], ['Bluetooth']]);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.classList).toContain('bq-on-head');
    // Its name first, its lines below it in their order.
    const tops = [...element.querySelectorAll('h2, p')].map(
      (line) => line.getBoundingClientRect().top,
    );
    expect(tops.length).toBe(3);
    expect([...tops].sort((one, other) => one - other)).toEqual(tops);
    expect(fixture.componentInstance.rolled()).toBeDefined();
  });

  it('puts a sign before the heading of a group, which still is its name', async () => {
    const fixture = TestBed.createComponent(DetailGroupComponent);
    fixture.componentRef.setInput('heading', 'Nearby');
    fixture.componentRef.setInput('icon', 'bluetooth-outline');
    fixture.componentRef.setInput('rows', true);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h3').textContent).toBe('Nearby');
    expect(
      element.querySelector('h3 ion-icon').getAttribute('aria-hidden'),
    ).toBe('true');
  });
});
