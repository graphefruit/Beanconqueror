import { Provider } from '@angular/core';

import {
  answerAt,
  jsonResponse,
} from '../../../brew-session/__tests__/fake-network';
import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { REFERENCE_GRAPH_TYPE } from '../../../enums/brews/referenceGraphType';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { kitchen } from '../../../test-utils/brew-form-data';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';

/** Reads a shared shot; nothing is uploaded while that is switched off. */
const WITH_VISUALIZER: Provider[] = [
  { provide: VisualizerService, useClass: VisualizerService },
];

/** A shot of three seconds up to 36 g, as somebody has shared it. */
function sharedShot(): BrewFlow {
  const flow = new BrewFlow();
  flow.weight = [0, 12, 24, 36].map((grams, second) => ({
    timestamp: `08:00:0${second}.000`,
    brew_time: `${second}.1`,
    actual_weight: grams,
    old_weight: 0,
    actual_smoothed_weight: grams,
    old_smoothed_weight: 0,
    calculated_real_flow: 0,
    not_mutated_weight: grams,
  }));
  return flow;
}

/** What has to be there for a brew, and what opens the form from outside. */
describe('The way into the form of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  for (const [what, key] of [
    ['bean', 'beans'],
    ['preparation', 'preparations'],
    ['grinder', 'mills'],
  ] as const) {
    for (const [state, left] of [
      [`no ${what}`, 0],
      [`only an archived ${what}`, 1],
    ] as const) {
      it(`is closed while there is ${state}, and the app says what a brew needs`, async () => {
        const entries = stored[key].slice(0, left);
        entries.forEach((entry) => (entry.finished = true));
        await form.store({ ...stored, [key]: entries });

        expect(await form.open()).toBeUndefined();

        expect(form.messages).toEqual(['CANT_START_NEW_BREW_TITLE']);
      });
    }
  }

  for (const link of [
    'https://beanconqueror.com/app/nfc/#3E95E1/START_BREW',
    'beanconqueror://int/bean/3E95E1/START_BREW',
  ]) {
    it(`is a tag or code of a bean, which is chosen then: ${link}`, async () => {
      const [, kenya] = stored.beans;
      kenya.internal_share_code = '3E95E1';
      await form.store(stored);

      await form.open({ link });

      expect(await form.fields.shown('Bean Type')).toBe('Kenya');
      expect((await form.save()).bean).toBe('Kenya');
    });
  }

  it('is a shared shot of Visualizer, which is the reference of the brew then', async () => {
    const shot = sharedShot();
    await form.store(stored, WITH_VISUALIZER);
    answerAt('https://visualizer.coffee', () =>
      Promise.resolve(
        jsonResponse({
          brewdata: { application: 'BEANCONQUEROR', brewFlow: shot },
        }),
      ),
    );
    const scale = new RecordedScale();
    await form.connect(scale);

    await form.open({ link: 'https://beanconqueror.com?visualizerShare=ABCD' });
    await form.tap('Start timer');
    scale.put({ brew: 20 });
    await form.wait(3000);
    await form.tap('Done');

    const { reference_flow_profile, config } = await form.save();
    expect(reference_flow_profile).toEqual({
      type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
      uuid: config.uuid,
    });
    const file = `importedGraph/${config.uuid}_flow_profile.json`;
    expect((form.file(file) as BrewFlow).weight).toEqual(shot.weight);
  });
});
