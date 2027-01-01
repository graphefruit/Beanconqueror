import {
  Component,
  Directive,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { hardwareBack } from '../../../../test-utils/hardware-back';
import {
  sanremoLibraryPath,
  sanremoProfilePath,
  sanremoProfilesPath,
  sanremoSchedulePath,
} from '../../../sanremo/sanremo-paths';
import { preparationMachineLink } from '../../preparation-detail-page/preparation-detail-link';
import { MachineColumnComponent } from '../machine-column.component';
import { MachineWay, machineWay } from '../machine-way';

const ways = new Map<string, MachineWay>();

@Directive()
class PageStub {
  protected readonly way = machineWay();
  public constructor() {
    ways.set(this.constructor.name.replace(/^_/, ''), this.way);
  }
}

const TEMPLATE = `<app-header><h1 tabindex="-1">{{ name }}</h1></app-header>
  <button type="button">{{ name }} row</button>`;

@Component({ selector: 'app-machine-page', template: TEMPLATE })
class MachineStub extends PageStub {
  protected readonly name = 'machine';
}
@Component({ selector: 'app-sanremo-schedule-page', template: TEMPLATE })
class ScheduleStub extends PageStub {
  protected readonly name = 'schedule';
}
@Component({ selector: 'app-sanremo-profiles-page', template: TEMPLATE })
class ProfilesStub extends PageStub {
  protected readonly name = 'profiles';
}
@Component({ selector: 'app-sanremo-library-page', template: TEMPLATE })
class LibraryStub extends PageStub {
  protected get name(): string {
    return `library ${this.way.group}`;
  }
}
@Component({ selector: 'app-sanremo-profile-page', template: TEMPLATE })
class ProfileStub extends PageStub {
  protected get name(): string {
    return `profile ${this.way.profile}`;
  }
}

describe('MachineColumnComponent', () => {
  let fixture: ComponentFixture<MachineColumnComponent>;
  let element: HTMLElement;
  let closed: number;
  let androidBack: ReturnType<typeof hardwareBack>;

  beforeEach(async () => {
    ways.clear();
    closed = 0;
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    TestBed.overrideComponent(MachineColumnComponent, {
      set: {
        imports: [
          MachineStub,
          ScheduleStub,
          ProfilesStub,
          LibraryStub,
          ProfileStub,
        ],
        schemas: [],
      },
    });
    androidBack = hardwareBack();
    fixture = TestBed.createComponent(MachineColumnComponent);
    fixture.componentRef.setInput('uuid', 'you');
    fixture.componentInstance.closed.subscribe(() => closed++);
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    await fixture.whenStable();
  });
  afterEach(() => element.remove());

  const top = () =>
    element.querySelector('.page:not([hidden]) h1')?.textContent?.trim();
  const go = async (path: string[]) => {
    fixture.componentInstance.open(path);
    await fixture.whenStable();
  };
  const back = async () => {
    fixture.componentInstance.back();
    await fixture.whenStable();
  };

  it('begins with the page of the machine, which knows that it is beside the list', () => {
    expect(top()).toBe('machine');
    expect(ways.size).toBe(1);
    const [way] = ways.values();
    expect(way.inPane).toBeTrue();
    expect(way.uuid).toBe('you');
  });

  it('shows the pages below it in its place and hands them their part of the path', async () => {
    await go(sanremoSchedulePath('you'));
    expect(top()).toBe('schedule');
    await back();
    await go(sanremoProfilesPath('you'));
    expect(top()).toBe('profiles');
    await go(sanremoLibraryPath('you', 'lever'));
    expect(top()).toBe('library lever');
    await go(sanremoProfilePath('you', 'preset-2'));
    expect(top()).toBe('profile preset-2');
    // From one profile to its copy, which is a page of its own.
    await go(sanremoProfilePath('you', 'copy'));
    expect(top()).toBe('profile copy');
  });

  it('goes back to a page that is there already, as it was left', async () => {
    const machine = element.querySelector('app-machine-page');
    const row = machine.querySelector('button');
    row.focus();
    await go(sanremoProfilesPath('you'));
    expect(document.activeElement?.textContent).toBe('profiles');
    await go(sanremoProfilePath('you', 'own'));
    await go(sanremoProfilesPath('you'));
    expect(element.querySelectorAll('.page').length).toBe(2);
    await go(preparationMachineLink('you'));

    expect(top()).toBe('machine');
    expect(element.querySelector('app-machine-page')).toBe(machine);
    expect(document.activeElement).toBe(row);
  });

  it('begins anew for another method, with its page and the focus there', async () => {
    await go(sanremoProfilesPath('you'));
    await go(sanremoProfilePath('you', 'own'));
    ways.clear();
    fixture.componentRef.setInput('uuid', 'other');
    await fixture.whenStable();

    expect(element.querySelectorAll('.page').length).toBe(1);
    expect(top()).toBe('machine');
    expect([...ways.values()].map(({ uuid }) => uuid)).toEqual(['other']);
    expect(document.activeElement?.textContent).toBe('machine');
  });

  it('goes back page by page with the key of Android, and leaves it alone once out of sight', async () => {
    await go(sanremoProfilesPath('you'));
    await go(sanremoProfilePath('you', 'own'));
    const press = async () => {
      const outcome = androidBack.press();
      await fixture.whenStable();
      return `${outcome}, ${top()}`;
    };
    expect(await press()).toBe('taken, profiles');
    expect(await press()).toBe('taken, machine');
    expect(closed).toBe(0);
    expect(await press()).toBe('taken, machine');
    expect(closed).toBe(1);

    // Another tab: the page stays in the document.
    element.hidden = true;
    expect(androidBack.press()).toBe('passed on');
    expect(closed).toBe(1);
    fixture.destroy();
    expect(androidBack.press()).toBe('passed on');
  });

  it('closes from its first page, and from any other once the machine is gone', async () => {
    await back();
    expect(closed).toBe(1);

    await go(sanremoProfilesPath('you'));
    await ways.values().next().value.leave('/home/profile/preparations');
    expect(closed).toBe(2);
  });
});
