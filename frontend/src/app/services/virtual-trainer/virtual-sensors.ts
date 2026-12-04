import { VirtualBluetooth } from './virtual-gatt';
import { VirtualHeartRateStrap } from './virtual-heart-rate-strap';
import { VirtualSmartTrainer, VirtualTrainerOptions } from './virtual-smart-trainer';

/**
 * What the in-app simulator pairs: an FTMS smart trainer (ERG + simulation) and a heart-rate
 * strap that follows the rider's effort, behind a `navigator.bluetooth`-compatible picker.
 */
export class VirtualSensors {
  readonly trainer: VirtualSmartTrainer;
  readonly strap: VirtualHeartRateStrap;
  readonly bluetooth: VirtualBluetooth;

  constructor(trainer: VirtualTrainerOptions = {}) {
    this.trainer = new VirtualSmartTrainer({ seed: Date.now() % 100_000, ...trainer });
    this.strap = new VirtualHeartRateStrap(() => this.trainer.physics.heartRate);
    this.bluetooth = new VirtualBluetooth([this.trainer.device, this.strap.device]);
  }

  dispose(): void {
    this.trainer.dispose();
    this.strap.dispose();
  }
}
