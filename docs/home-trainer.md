# Home trainer: protocols, brands and Garmin

How Koval drives smart trainers from the browser, what each brand exposes, and what the Garmin
integration does (and does not) cover. Research as of December 2026.

## How the app talks to a trainer

Web Bluetooth, from the browser, no app to install. Works in Chrome, Edge and Opera on desktop
(Windows, macOS, ChromeOS, Linux) and in Chrome on Android, over HTTPS. Safari, Firefox and every
iOS browser lack Web Bluetooth (Bluefy, a third-party iOS browser, is the usual workaround).

On iPhone/iPad the device manager says so and points to Bluefy, the WebBLE Safari extension
(iOS 26+), or sending the workout to a Garmin (`known-devices.util.ts`, `unsupportedBluetoothKey`).

**Reconnecting on the next visit.** Each real device that connects is remembered per role by its
browser id (`localStorage`, `koval.bluetooth.knownDevices`; ids only). When the device manager
opens (also on "Start training" with nothing paired), `BluetoothService.restoreKnownDevices`
calls `navigator.bluetooth.getDevices()` and, for each remembered device the browser still grants,
`SensorConnection.restore` waits for one advertisement (`watchAdvertisements`, which Chromium
requires before connecting a `getDevices()` device; 10 s max) and connects without the chooser.
A device that is off stays "Not connected" without an error. "Forget" drops it from the list;
simulated devices are never remembered. Where `getDevices()` is missing (older Chromium, or the
permissions backend is off, which is the default in desktop Chrome), starting a ride
(`WorkoutExecutionService.startWorkout`, from its click) calls
`BluetoothService.reconnectLastTrainer`: the chooser opens filtered on the remembered trainer's
name, so one tap reconnects it; on cancel the device manager opens. The live page also tries the
silent restore as it opens. The device manager shows, under each connected device, how long ago
its last packet arrived (`dataAge$`), so a trainer reporting 0 W is not mistaken for a silent one,
and "Copy diagnostic" copies a Bluetooth trace (services, protocol, first raw packets).

| Protocol | Service | Used for |
| --- | --- | --- |
| FTMS (Fitness Machine Service) | `0x1826` | Data (Indoor Bike Data `0x2AD2`), ERG (Set Target Power `0x05`), flat road (Indoor Bike Simulation `0x11`), control ownership (Request Control `0x00`, Machine Status `0x2ADA`) |
| Tacx FE-C over BLE | `6e40fec1-b5a3-f393-e0a9-e50e24dcca9e` | ANT+ FE-C pages tunnelled over BLE: page 16/25 data, page 49 target power, page 51 track resistance. Fallback for Tacx units without FTMS |
| Heart Rate | `0x180D` | Chest straps (Garmin HRM-Pro/200/Fit and others broadcast BLE HR) |
| Cycling Power | `0x1818` | Power meters (pedals, cranks); preferred over the trainer's own power |
| CSC | `0x1816` | Cadence/speed sensors |

FTMS is preferred whenever a trainer exposes it. ERG behaviour implemented in `erg-driver.ts`:
Request Control → Start → target; targets sent only when they change (≤ 1 Hz on ramps), clamped
to the Supported Power Range; everything re-sent after a reconnect or a "control permission lost"
status (another app took the trainer); load released on pause, free blocks and below 45 rpm for
3 s (ERG death spiral), restored once the rider spins above 65 rpm.

SIM (slope) mode, switched from the live dashboard: the rider sets a slope (−10 to 20 %, 0.5 %
steps) and the driver sends it instead of the target power, through FTMS Indoor Bike Simulation
`0x11` (grade in 0.01 %, Crr 0.004, Cw 0.51) or FE-C page 51 track resistance. Same guarantees as
ERG: one command in flight, sent on change, re-sent after a reconnect or lost control. The
low-cadence guard does not apply. SIM is offered only when the trainer supports simulation.

In-ride adjustments (`workout-execution.service.ts`, `live-session/ride-controls/`): intensity
±1/±5 % of the planned targets (↑/↓, Shift for ±5, clamped 50–150 %, kept in the crash-recovery
checkpoint), extend the current block by one minute (E; ramps hold their end value over the extra
time) and back to the previous block (B). Recorded block targets use the adjusted values.

## Brand matrix

| Brand / models | Control over BLE | Notes |
| --- | --- | --- |
| Garmin Tacx NEO 3M, NEO 2T (current firmware), NEO Bike / Bike Plus | FTMS (+ Tacx FE-C service) | NEO 2T gained FTMS by firmware (~2.x). FE-C service kept for older firmware |
| Garmin Tacx FLUX S / FLUX 2, Flow Smart, Vortex Smart | FTMS after a Tacx Utility firmware update | Wheel-on units need a spin-down calibration in the Tacx app |
| Garmin Tacx NEO Smart (1), early NEO 2 | Tacx FE-C over BLE only | Garmin announced no FTMS update for older NEOs: handled by the FE-C fallback |
| Garmin Tacx Boost, Satori | None (not controllable) | Shows as unavailable for ERG if it streams data at all |
| Wahoo KICKR (v4 fw 3.5.1+, v5 fw 4.2+, v6), CORE, MOVE, BIKE, SNAP (recent) | FTMS | Pre-2021 firmware only had Wahoo's proprietary `a026e005…` control: update the firmware in the Wahoo app (not implemented) |
| Elite Suito, Direto, Justo | FTMS | FTMS documented for Suito; firmware through Elite's Upgrado app |
| Zwift Hub, JetBlack Volt, Saris H3 | FTMS | |
| Wattbike Atom, Stages SB20 | FTMS (reported, not verified) | Wattbike firmware through the Wattbike Hub app |

A trainer usually accepts one or two BLE connections: close Zwift, the vendor app or a phone
paired to the trainer before pairing it in Koval.

## Garmin: what is needed and what is not

- **Trainer control from the web app: nothing from Garmin.** Tacx trainers are driven directly over
  Bluetooth (FTMS, or FE-C for older units). Garmin Connect has no cloud API to control a trainer.
- **Workouts on Garmin devices (Edge, watches) and therefore on a Tacx trainer paired to an Edge:**
  already implemented in `backend/.../integration/garmin/` (`GarminTrainingTargetService`,
  `GarminWorkoutMapper`, auto-push via `GarminWorkoutSyncProvider`). The Edge then drives the trainer
  itself (ANT+ FE-C / BLE). This needs the **Garmin Connect Developer Program** approval with the
  **Training API** enabled on the app (business application, free, approval-gated), plus the
  existing `GARMIN_CONSUMER_KEY` / `GARMIN_CONSUMER_SECRET` / `GARMIN_REDIRECT_URI` secrets.
- **Rides recorded on an Edge/watch coming back to Koval:** the Activity API push webhook, already
  implemented (`GarminWebhookController`, `GARMIN_WEBHOOK_TOKEN`).
- Rides recorded in the browser are saved by Koval directly; pushing them to Garmin Connect is not
  implemented (it would need an activity-upload permission from Garmin, to be confirmed with them).

## Testing without hardware

`frontend/src/app/services/virtual-trainer/` contains GATT-level virtual devices (FTMS and/or Tacx
FE-C trainer, heart-rate strap) with a rider/road physics model. They behave like real peripherals
for the app's code (allowed services, indications before control writes, one GATT operation at a
time, link drops) and power:

- the in-app **Simulate** switch in the device manager (no hardware needed, any browser);
- `bluetooth.service.spec.ts`, `erg-driver.spec.ts`, `tacx-fec.util.spec.ts` and
  `home-trainer-ride.integration.spec.ts` (a full ride, from workout targets to the saved session);
- `e2e-smoke/home-trainer.spec.ts`, which injects them as `navigator.bluetooth` in Chromium and
  runs the user flow: pair, ride with ERG, radio dropout, save.

What still needs a real trainer once before release: one ride each on a recent Tacx (FTMS), an
old Tacx NEO (FE-C path) and a Wahoo or Elite unit, to confirm vendor quirks the virtual devices
cannot know about.
