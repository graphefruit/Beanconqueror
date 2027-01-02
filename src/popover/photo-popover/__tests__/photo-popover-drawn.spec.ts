import { Component, signal, ViewEncapsulation } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { refreshTextScale } from '../../../classes/angular/text-scale';
import { Announcer } from '../../../services/a11y/announcer.service';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { DrawnPart } from '../../../test-utils/drawn-part';
import { PhotoPopoverComponent } from '../photo-popover.component';

@Component({
  imports: [PhotoPopoverComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../test-utils/drawn-part.scss',
    '../../../theme/bq-tokens.scss',
    '../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" lang="de" [style.width.px]="width()">
    <photo-popover single [photos]="['gone']" [title]="title()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
  public readonly title = signal('');
}

describe('the head of a photo as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() =>
    part.open(HostComponent, [
      { provide: ModalController, useValue: {} },
      { provide: Announcer, useValue: {} },
      {
        provide: UIFileHelper,
        useValue: { getInternalFileSrc: () => Promise.resolve('') },
      },
    ]),
  );
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  it('keeps a name over three lines off its edges', async () => {
    part.host.title.set(
      'Äthiopische Jebena aus dem Urlaub, für besondere Sonntage im Garten der Großeltern',
    );
    for (const width of [320, 390]) {
      await part.resize(width);
      const [head, name] = [part.place('ion-toolbar'), part.place('h1')];
      expect(name.bottom - name.top).toBeGreaterThan(50);
      expect(name.top - head.top).toBeGreaterThanOrEqual(8);
      expect(head.bottom - name.bottom).toBeGreaterThanOrEqual(8);
    }
  });

  it('parts a word wider than its line with a hyphen', async () => {
    part.host.title.set('Kaffeevollautomatenzubereitungsmethode');
    await part.resize(320);
    expect(getComputedStyle(part.find('h1')).hyphens).toBe('auto');
  });
});
