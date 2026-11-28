import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentProviders,
  ErrorHandler,
  NgZone,
  ɵNoopNgZone as NoopNgZone,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  changeDetectionProviders,
  CheckNoChangesSwitch,
} from './check-no-changes';

const switchedOff: CheckNoChangesSwitch = {
  production: false,
  CHECK_NO_CHANGES: { enabled: false, intervalMs: 0 },
};

function switchedOn(intervalMs: number): CheckNoChangesSwitch {
  return { production: false, CHECK_NO_CHANGES: { enabled: true, intervalMs } };
}

/** Like most components today: Eager, with a plain field set in a timer. */
@Component({
  selector: 'app-plain-field',
  template: '{{ label }}',
  // The case under test is the Eager majority of today's components.
  // eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
  changeDetection: ChangeDetectionStrategy.Eager,
})
class PlainFieldComponent {
  public label = 'before';
}

/** A plain field that changes on every read, in a view nobody marks dirty. */
@Component({
  selector: 'app-unsignalled-getter',
  template: '{{ count }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class UnsignalledGetterComponent {
  private reads = 0;
  public get count(): number {
    return this.reads++;
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Renders PlainFieldComponent, sets its field in a timer started inside the
 * app's zone (as a click handler or a plugin callback would), and returns what
 * the ErrorHandler received and what the view shows afterwards.
 */
async function setFieldInTimer(
  providers: EnvironmentProviders[],
): Promise<{ errors: unknown[]; text: string }> {
  const errors: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      providers,
      {
        provide: ErrorHandler,
        useValue: { handleError: (e: unknown) => errors.push(e) },
      },
    ],
  });
  const fixture = TestBed.createComponent(PlainFieldComponent);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  TestBed.inject(NgZone).run(() =>
    setTimeout(() => (fixture.componentInstance.label = 'after')),
  );
  await wait(120);
  return { errors, text: fixture.nativeElement.textContent.trim() };
}

describe('changeDetectionProviders', () => {
  it('keeps zone.js change detection while the switch is off', () => {
    TestBed.configureTestingModule({
      providers: changeDetectionProviders(switchedOff),
    });
    expect(TestBed.inject(NgZone)).not.toBeInstanceOf(NoopNgZone);
  });

  it('never leaves zone.js in a production build', () => {
    TestBed.configureTestingModule({
      providers: changeDetectionProviders({
        production: true,
        CHECK_NO_CHANGES: { enabled: true, intervalMs: 1000 },
      }),
    });
    expect(TestBed.inject(NgZone)).not.toBeInstanceOf(NoopNgZone);
  });

  it('runs the app zoneless when switched on', () => {
    TestBed.configureTestingModule({
      providers: changeDetectionProviders(switchedOn(0)),
    });
    expect(TestBed.inject(NgZone)).toBeInstanceOf(NoopNgZone);
  });

  it('lets zone.js pick up a plain field set in a timer while off', async () => {
    const { errors, text } = await setFieldInTimer(
      changeDetectionProviders(switchedOff),
    );
    expect(errors).toEqual([]);
    expect(text).toBe('after');
  });

  it('reports a plain field set in a timer of an Eager view when switched on', async () => {
    const { errors, text } = await setFieldInTimer(
      changeDetectionProviders(switchedOn(20)),
    );
    expect(text).toBe('before');
    expect(errors.length).toBeGreaterThan(0);
    expect((errors[0] as Error).message).toContain('NG0100');
  });

  it('reports an unsignalled change in an OnPush view on the next tick', () => {
    TestBed.configureTestingModule({
      providers: changeDetectionProviders(switchedOn(0)),
    });
    const fixture = TestBed.createComponent(UnsignalledGetterComponent);
    expect(() => fixture.detectChanges()).toThrowError(/NG0100/);
  });
});
