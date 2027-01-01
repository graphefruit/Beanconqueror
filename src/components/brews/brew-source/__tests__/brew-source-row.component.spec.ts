import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { BrewSource } from '../../../../stores/brews/brew-source-rules';
import { DetailGroupComponent } from '../../../ui/detail/detail-group.component';
import { BrewSourceRowComponent } from '../brew-source-row.component';

@Component({
  selector: 'app-source-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewSourceRowComponent, DetailGroupComponent],
  template: `
    <app-detail-group heading="Equipment">
      <p>V60</p>
      <app-brew-source-row [source]="source()" (opened)="opened.push($event)" />
    </app-detail-group>
  `,
})
class SourceHostComponent {
  public readonly source = signal<BrewSource>({ app: 'xBloom' });
  public readonly opened: string[] = [];
}

describe('BrewSourceRowComponent', () => {
  let fixture: ComponentFixture<SourceHostComponent>;

  const host = () => fixture.nativeElement as HTMLElement;
  const row = () => host().querySelector<HTMLElement>('.row');

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', en);
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(SourceHostComponent);
    host().style.width = '320px';
    await fixture.whenStable();
  });

  it('ends its card from edge to edge, whatever the names are long', async () => {
    const card = host().querySelector('section').getBoundingClientRect();
    expect(row().getBoundingClientRect().left).toBeCloseTo(card.left, 0);
    expect(row().getBoundingClientRect().right).toBeCloseTo(card.right, 0);
    expect(row().getBoundingClientRect().bottom).toBeCloseTo(card.bottom, 0);

    fixture.componentInstance.source.set({
      app: 'x'.repeat(512),
      device: 'y'.repeat(512),
      link: { url: 'https://example.com/', host: `${'z'.repeat(63)}.com` },
    });
    await fixture.whenStable();
    expect(row().scrollWidth).toBe(row().clientWidth);
  });

  it('is a key named as it reads that hands on the address, without one plain text', async () => {
    expect(row().tagName).toBe('DIV');

    fixture.componentInstance.source.set({
      app: 'xBloom',
      link: { url: 'https://example.com/42', host: 'example.com' },
    });
    await fixture.whenStable();
    expect(row().tagName).toBe('BUTTON');
    expect(row().getAttribute('aria-label')).toBe(
      'From xBloom, added, opens example.com in the browser',
    );
    expect(row().getBoundingClientRect().height).toBeGreaterThanOrEqual(60);

    row().click();
    expect(fixture.componentInstance.opened).toEqual([
      'https://example.com/42',
    ]);
  });
});
