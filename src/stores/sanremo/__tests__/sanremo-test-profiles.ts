import { SanremoProfile } from '../profile-codec';

/** Two stages: a linear 9 bar ramp with final weight, then a flow stage with its own temperature. */
export function sanremoTestProfile(): SanremoProfile {
  return {
    magic: 0x56,
    armed: 1,
    kff: 40,
    pmax: 90,
    maxVolume: 36,
    maxTime: 1200,
    compliance: 8,
    kpP: 10,
    kiP: 64,
    kpF: 4,
    kiF: 12,
    stages: [
      {
        mode: 0,
        shape: 1,
        target: 90,
        ramp: 40,
        limit: 40,
        exits: [
          { kind: 1, raw: 300 },
          { kind: 7, raw: 360 },
          { kind: 0, raw: 0 },
        ],
        opt8: 5,
        opt16: 360,
      },
      {
        mode: 1,
        shape: 0,
        target: 20,
        ramp: 0,
        limit: 0,
        exits: [
          { kind: 6, raw: 10 },
          { kind: 0, raw: 0 },
          { kind: 0, raw: 0 },
        ],
        opt8: 0,
        opt16: 930,
      },
    ],
  };
}
