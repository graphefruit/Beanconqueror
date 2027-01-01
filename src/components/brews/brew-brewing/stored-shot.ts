import type { BrewSession } from '../../../brew-session/brew-session';
import type { Brew } from '../../../classes/brew/brew';
import type { UIToast } from '../../../services/uiToast';
import type { FlowProfileReader } from '../graph/flow-profile-reader.service';

/**
 * Loads the stored shot of the brew that is edited. A graph that cannot be read
 * is reported; its file stays as it is, because an empty profile is not saved.
 */
export async function loadStoredShot(
  brew: Brew,
  session: Pick<BrewSession, 'load'>,
  app: {
    readonly flowReader: Pick<FlowProfileReader, 'read'>;
    readonly uiToast: Pick<UIToast, 'showErrorToast'>;
  },
): Promise<void> {
  const flow =
    brew.flow_profile === ''
      ? null
      : await app.flowReader.read(
          `brews/${brew.config.uuid}_flow_profile.json`,
        );
  if (!flow && brew.flow_profile !== '') {
    void app.uiToast.showErrorToast('BREW_GRAPH_NOT_READ');
  }
  // Somebody can have entered another one by now. The form has all else that is stored of it.
  const { brew_time: seconds, brew_time_milliseconds: milliseconds } = brew;
  const time = { seconds, milliseconds };
  session.load({ measured: { time }, ...(flow && { flow }) });
}
