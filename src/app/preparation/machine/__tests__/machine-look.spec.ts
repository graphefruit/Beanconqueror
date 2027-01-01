import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';
import { NEVER } from 'rxjs';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { SearchAccess } from '../../../../services/search-access.service';
import {
  NearbyDevicesComponent,
  NearbyTexts,
} from '../../../equipment/nearby-devices.component';
import { ReportRow } from '../../../equipment/reported-values.component';
import {
  FirmwareQuestion,
  MachineDoneComponent,
} from '../machine-done.component';

@Component({
  imports: [MachineDoneComponent, NearbyDevicesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../theme/_outline-pill.scss',
  ],
  template: `<div [style.width.px]="width()">
    <app-machine-done
      [said]="{ title: 'Connected', text: '', sign: 'done' }"
      [report]="report"
      [firmware]="firmware"
      [settings]="{
        wakeLock: true,
        stayConnected: true,
        stopOnNoWeightChange: false,
      }"
    />
    <app-nearby-devices
      kindName="Move 2"
      state="connecting"
      name="MOVE2"
      [texts]="texts"
      [search]="search"
      [longest]="20"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(288);
  protected readonly search = () => NEVER;
  protected readonly texts: NearbyTexts = {
    searchHint: 'Switch it on',
    severalHint: 'Which one?',
    nothingTitle: 'Nothing found',
    nothingItems: [],
    connecting: 'Connecting',
    connectingAside: 'It only reads',
    failed: { title: 'Not connected', text: 'It refused' },
    silent: { title: 'No values', text: 'It tells nothing' },
    other: 'Another one',
    found: (count) => `${count} found`,
  };
  protected readonly report: ReportRow[] = [
    { key: 'Temperature', value: [{ number: '93', unit: '°C' }] },
  ];
  protected readonly firmware: FirmwareQuestion = {
    choice: 'custom',
    isDetected: true,
    isAsking: false,
    standardLine: 'Firmware of Sanremo · board 1.41',
  };
}

describe('The steps of connecting a machine with the tokens of the app', () => {
  let fixture: ComponentFixture<HostComponent>;
  let page: HTMLElement;

  async function draw(fontSize = ''): Promise<void> {
    document.documentElement.style.fontSize = fontSize;
    refreshTextScale(document);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: SearchAccess,
          useValue: {
            ask: () => new Promise(() => undefined),
            returned: NEVER,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(HostComponent);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  const box = (part: string) =>
    page.querySelector(part).getBoundingClientRect();

  it('makes the whole row of a setting its switch', async () => {
    await draw();
    for (const toggle of page.querySelectorAll('ion-toggle')) {
      const { height, width } = toggle.getBoundingClientRect();
      const row = toggle.parentElement;
      expect(height).toBeGreaterThanOrEqual(44);
      expect(row.clientHeight - height).toBeLessThanOrEqual(1);
      expect(width).toBe(row.clientWidth);
    }
  });

  it('keeps the lines of the firmware within the card at 200 % text', async () => {
    await draw('32px');
    for (const words of page.querySelectorAll('.radio .m-texts')) {
      const row = words.parentElement;
      const end =
        row.getBoundingClientRect().right -
        parseFloat(getComputedStyle(row).paddingRight);
      expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(
        end + 0.5,
      );
    }
  });

  it('puts a value below its name at large text, and beside it otherwise', async () => {
    await draw();
    expect(box('.entry > .value').top).toBeLessThan(
      box('.entry > .words').bottom,
    );
    TestBed.resetTestingModule();
    await draw('32px');
    expect(box('.entry > .value').top).toBeGreaterThanOrEqual(
      box('.entry > .words').bottom,
    );
  });

  it('gives Cancel the width of the card once it stands below the words', async () => {
    await draw();
    fixture.componentInstance.width.set(600);
    await fixture.whenStable();
    expect(box('.cancel').width).toBeLessThan(140);

    fixture.componentInstance.width.set(240);
    await fixture.whenStable();
    expect(box('.cancel').top).toBeGreaterThan(box('.busy .words').bottom);
    expect(box('.cancel').width).toBe(240 - 2 * 16);
  });
});
