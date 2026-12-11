/**
 * Tells whether the laptop runs on battery (Battery Status API: Chromium only; elsewhere the
 * device is taken as plugged in). Returns a function that stops watching.
 */

interface BatteryManager extends EventTarget {
  charging: boolean;
}

type NavigatorWithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> };

export function watchBattery(onChange: (onBattery: boolean) => void): () => void {
  const getBattery = (navigator as NavigatorWithBattery).getBattery;
  if (!getBattery) return () => undefined;
  let battery: BatteryManager | undefined;
  let stopped = false;
  const report = () => battery && onChange(!battery.charging);
  getBattery
    .call(navigator)
    .then((b) => {
      if (stopped) return;
      battery = b;
      b.addEventListener('chargingchange', report);
      report();
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    battery?.removeEventListener('chargingchange', report);
  };
}
