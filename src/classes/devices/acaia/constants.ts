// unused currently
export const SCALE_SERVICE_UUID = '00001820-0000-1000-8000-00805f9b34fb';
export const SCALE_CHARACTERISTIC_UUID = '00002a80-0000-1000-8000-00805f9b34fb';

// unused currently
export const PYXIS_SERVICE_UUID = '49535343-FE7D-4AE5-8FA9-9FAFD205E455';
export const PYXIS_TX_CHARACTERISTIC_UUID =
  '49535343-8841-43F4-A8D4-ECBE34729BB3';
export const PYXIS_RX_CHARACTERISTIC_UUID =
  '49535343-1E4D-4BD9-BA61-23C647249616';

// Newer Pyxis hardware (STMicroelectronics BLE module, MAC prefix 00:80:E1)
// exposes the ST "P2P" layout instead: service FE40 with a write (FE41)
// and a notify (FE42) characteristic.
export const PYXIS_STM_SERVICE_UUID = '0000FE40-CC7A-482A-984A-7F2ED5B3E58F';
export const PYXIS_STM_TX_CHARACTERISTIC_UUID =
  '0000FE41-8E22-4541-9D4C-21EDAE82ED19';
export const PYXIS_STM_RX_CHARACTERISTIC_UUID =
  '0000FE42-8E22-4541-9D4C-21EDAE82ED19';

export const MAGIC1 = 0xef;
export const MAGIC2 = 0xdd;

// Command 0x33 (51) frames have no length byte: byte 3 is already the low
// byte of the weight. Observed on the Pyxis (ST module) as a fixed 14-byte
// frame sent together with every weight event, e.g.
// ef dd 33 ef 03 00 00 02 0c 01 05 00 f2 14
export const CMD_NO_LENGTH_BYTE = 0x33;
export const CMD_NO_LENGTH_BYTE_FRAME_LENGTH = 14;
