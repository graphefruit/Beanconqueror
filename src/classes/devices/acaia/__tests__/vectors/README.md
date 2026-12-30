# Acaia Open Protocol test vectors

The JSON files in this folder are copied unchanged from the Acaia SDK:

- Source: https://github.com/acaia/AcaiaSDK/tree/36209c000f0b1cb76c7570ad0890af38f6176795/protocol/vectors
- Commit: `36209c000f0b1cb76c7570ad0890af38f6176795` (SDK 1.0.0)
- Copyright 2026 Acaia Corp.
- License: the test vectors are licensed under the Apache License, Version 2.0 (see `LICENSE` in
  this folder). The specification they belong to, the Acaia Open Protocol 1.0, is licensed under
  the Creative Commons Attribution 4.0 International License (CC BY 4.0).

`protocol.spec.ts` drives every case of these files through `../protocol.ts`.

`../pyxis2-pour.json` is not from the SDK: Ali Sarkis (mshtawythug) recorded it from a Pyxis2 and
contributed it to BeanConqueror; its expected values come from the reference implementation of the SDK.
