/**
 * Browser bundle injected by the home-trainer smoke test: replaces `navigator.bluetooth` with
 * virtual GATT devices (an FTMS smart trainer and a heart-rate strap), so the app's real
 * Bluetooth code pairs, streams and sends ERG commands exactly as with hardware.
 * The devices are exposed on `window.__virtualBle` for the test to inspect and disturb.
 */
import { VirtualBluetooth } from '../../src/app/services/virtual-trainer/virtual-gatt';
import { VirtualHeartRateStrap } from '../../src/app/services/virtual-trainer/virtual-heart-rate-strap';
import { VirtualSmartTrainer } from '../../src/app/services/virtual-trainer/virtual-smart-trainer';

const trainer = new VirtualSmartTrainer({
  id: 'e2e-trainer',
  name: 'Virtual FTMS Trainer',
  rider: { cadence: 90, freePower: 160, noiseW: 4 },
});
const strap = new VirtualHeartRateStrap(() => trainer.physics.heartRate, {
  id: 'e2e-hrm',
  name: 'Virtual HRM',
});
const bluetooth = new VirtualBluetooth([trainer.device, strap.device]);

Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
(window as unknown as Record<string, unknown>)['__virtualBle'] = { trainer, strap, bluetooth };
