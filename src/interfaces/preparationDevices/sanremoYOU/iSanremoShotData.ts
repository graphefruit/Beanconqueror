export interface ISanremoShotData {
  status: number;
  description: string;
  groupStatus: number;
  statusPhase: number;
  alarms: number;
  warnings: number;
  tempBoilerCoffe: number;
  tempBolierServices: number;
  pumpServicesPress: number;
  pumpPress: number;
  counterVol: number;
  realtimeFlow: number;
  setPressPaddle: number;
  localTimeString: string;
  wifiSignal: number;
}
