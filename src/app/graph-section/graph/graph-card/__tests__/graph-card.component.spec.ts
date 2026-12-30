import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../../../classes/brew/brewFlow';
import { Graph } from '../../../../../classes/graph/graph';
import { FlowProfileReader } from '../../../../../components/brews/graph/flow-profile-reader.service';
import { GraphButtonComponent } from '../../../../../components/brews/graph/graph-button/graph-button.component';
import { IGraph } from '../../../../../interfaces/graph/iGraph';
import {
  BrewUsageStore,
  EquipmentUsage,
} from '../../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../../stores/core/read-only';
import { GraphCardComponent } from '../graph-card.component';

function graph(fields: Partial<IGraph> = {}): DeepReadonly<IGraph> {
  const entry = new Graph();
  entry.name = 'Turbo';
  entry.flow_profile = 'graphs/turbo.json';
  entry.config.uuid = 'g1';
  Object.assign(entry, fields);
  return JSON.parse(JSON.stringify(entry)) as IGraph;
}

describe('GraphCardComponent', () => {
  const usage = signal<ReadonlyMap<string, Partial<EquipmentUsage>>>(new Map());
  let read: jasmine.Spy;
  let fixture: ComponentFixture<GraphCardComponent>;
  const FLOW = { weight: [] } as unknown as BrewFlow;

  beforeEach(() => {
    usage.set(new Map());
    read = jasmine.createSpy('read').and.resolveTo(FLOW);
    TestBed.overrideComponent(GraphButtonComponent, {
      set: { imports: [], template: '<button class="graph"></button>' },
    });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BrewUsageStore, useValue: { byGraph: usage } },
        { provide: FlowProfileReader, useValue: { read } },
      ],
    });
    fixture = TestBed.createComponent(GraphCardComponent);
  });

  const element = () => fixture.nativeElement as HTMLElement;

  async function show(entry: DeepReadonly<IGraph>, expanded = false) {
    fixture.componentRef.setInput('graph', entry);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('names the brews brewed against it below its name, and nothing without', async () => {
    usage.set(new Map([['g1', { brews: 12 }]]));
    await show(graph());
    expect(element().textContent).toContain('GRAPH_USED_IN_LINE');

    usage.set(new Map());
    fixture.detectChanges();
    expect(element().textContent).not.toContain('GRAPH_USED_IN_LINE');
  });

  it('reads its file only once it is opened', async () => {
    await show(graph());
    expect(read).not.toHaveBeenCalled();
    expect(element().querySelector('app-graph-button')).toBeNull();

    await show(graph(), true);
    expect(read).toHaveBeenCalledOnceWith('graphs/turbo.json');
    const button = fixture.debugElement.query(
      (node) => node.componentInstance instanceof GraphButtonComponent,
    ).componentInstance as GraphButtonComponent;
    expect(button.flow()).toBe(FLOW);
    expect(button.label()).toBe('GRAPH_ENLARGE');
  });

  it('shows notes and the brews when opened, and says when no brew uses it', async () => {
    await show(graph({ note: '6 bar, coarse' }), true);

    expect(element().textContent).toContain('6 bar, coarse');
    expect(element().textContent).toContain('GRAPH_USED_IN_NONE');
  });

  it('leaves out the notes when there are none', async () => {
    await show(graph(), true);

    expect(element().textContent).not.toContain('NOTES');
  });

  it('asks for the large graph from its curve', async () => {
    const enlarge = jasmine.createSpy('enlarge');
    fixture.componentInstance.enlarge.subscribe(enlarge);
    await show(graph(), true);

    const button = fixture.debugElement.query(
      (node) => node.componentInstance instanceof GraphButtonComponent,
    ).componentInstance as GraphButtonComponent;
    button.pressed.emit();

    expect(enlarge).toHaveBeenCalledTimes(1);
  });
});
