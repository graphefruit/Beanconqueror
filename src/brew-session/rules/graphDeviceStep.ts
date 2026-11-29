/** The graph of the brew form and whether the chosen method is an espresso. */
export interface GraphDeviceState<G> {
  graph: G | undefined;
  espresso: boolean;
}

/**
 * What the graph needs so its devices follow the form, whichever way the
 * method changed (chooser, repeated brew, template, edited method):
 * - 'connect': a graph that was not there before, e.g. because the previous
 *   method hid "While brewing", connects its devices as on opening the form.
 * - 'switch': the same graph switches between espresso and filter, which
 *   attaches or ends the pressure sensor.
 */
export function graphDeviceStep<G>(
  _connected: GraphDeviceState<G>,
  _now: GraphDeviceState<G>,
): 'none' | 'connect' | 'switch' {
  if (_now.graph === undefined) {
    return 'none';
  }
  if (_now.graph !== _connected.graph) {
    return 'connect';
  }
  return _now.espresso === _connected.espresso ? 'none' : 'switch';
}
