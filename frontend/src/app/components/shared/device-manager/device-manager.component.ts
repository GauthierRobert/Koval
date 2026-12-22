import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest } from 'rxjs';
import { BluetoothService } from '../../../services/bluetooth.service';
import {
  ConnectionStatus,
  DEVICE_ROLES,
  DeviceConnectionState,
  DeviceRole,
} from '../../../models/bluetooth-types.model';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { IconComponent, IconShapeComponent } from '../icon/icon.component';
import { circle, IconShape } from '../icon/icon-shape';
import { SPORT_SHAPES } from '../sport-icon/sport-icon.shapes';
import { NAV_ICON_SHAPES } from '../../layout/app-nav/nav-icon.shapes';

/** Crank and chainring with a rotation arrow. */
const CADENCE_SHAPE: IconShape = {
  tint: [circle(11, 13, 6)],
  stroke: [
    circle(11, 13, 6),
    'm11 13 5 5',
    'M15 18.5h3.5',
    'M3.5 8.5A9 9 0 0 1 15 4.2',
    'm13 2.5 2 1.7-1.6 2.1',
  ],
  solid: [circle(11, 13, 1.6)],
};

interface RoleView {
  role: DeviceRole;
  icon: IconShape;
  nameKey: string;
}

const ROLE_VIEWS: Record<DeviceRole, RoleView> = {
  trainer: {
    role: 'trainer',
    icon: SPORT_SHAPES.CYCLING,
    nameKey: 'DEVICE_MANAGER.DEVICE_SMART_TRAINER',
  },
  heartRate: {
    role: 'heartRate',
    icon: NAV_ICON_SHAPES.heart,
    nameKey: 'DEVICE_MANAGER.DEVICE_HEART_RATE_MONITOR',
  },
  powerMeter: {
    role: 'powerMeter',
    icon: NAV_ICON_SHAPES.zap,
    nameKey: 'DEVICE_MANAGER.DEVICE_POWER_METER',
  },
  cadence: {
    role: 'cadence',
    icon: CADENCE_SHAPE,
    nameKey: 'DEVICE_MANAGER.DEVICE_CADENCE_SENSOR',
  },
};

const STALE_DATA_S = 5;

const BUSY: ReadonlySet<ConnectionStatus> = new Set(['scanning', 'connecting']);
const LINKED: ReadonlySet<ConnectionStatus> = new Set(['connected', 'reconnecting']);

@Component({
  selector: 'app-device-manager',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe, ModalShellComponent, IconComponent, IconShapeComponent],
  templateUrl: './device-manager.component.html',
  styleUrl: './device-manager.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceManagerComponent {
  private bluetoothService = inject(BluetoothService);

  readonly roles = DEVICE_ROLES.map((r) => ROLE_VIEWS[r]);
  readonly isSupported = this.bluetoothService.isSupported;
  readonly unsupportedKey = this.bluetoothService.unsupportedKey;
  readonly vm$ = combineLatest({
    devices: this.bluetoothService.devices$,
    erg: this.bluetoothService.ergState$,
    simulating: this.bluetoothService.simulating$,
    dataAge: this.bluetoothService.dataAge$,
  });

  /** Past this, a connected device that sent data before is shown as silent. */
  readonly staleAfterS = STALE_DATA_S;

  private readonly diagnosticCopied = new BehaviorSubject(false);
  readonly diagnosticCopied$ = this.diagnosticCopied.asObservable();

  /** Copies the Bluetooth trace so the user can send it when a device misbehaves. */
  copyDiagnostics(): void {
    const report = this.bluetoothService.diagnosticsReport();
    console.info(report);
    navigator.clipboard
      ?.writeText(report)
      .then(() => {
        this.diagnosticCopied.next(true);
        setTimeout(() => this.diagnosticCopied.next(false), 2500);
      })
      .catch(() => undefined);
  }

  statusKey(state: DeviceConnectionState): string {
    return 'DEVICE_MANAGER.STATUS_' + state.status.toUpperCase();
  }

  /** Something was tried: only then is there a Bluetooth trace worth sending. */
  hasTrace(devices: Record<DeviceRole, DeviceConnectionState>): boolean {
    return Object.values(devices).some((state) => state.status !== 'disconnected');
  }

  isBusy(state: DeviceConnectionState): boolean {
    return BUSY.has(state.status);
  }

  isLinked(state: DeviceConnectionState): boolean {
    return LINKED.has(state.status);
  }

  onAction(state: DeviceConnectionState): void {
    if (this.isLinked(state)) this.bluetoothService.forget(state.role);
    else void this.bluetoothService.pair(state.role);
  }

  toggleErg(enabled: boolean): void {
    this.bluetoothService.setErgEnabled(enabled);
  }

  toggleSimulation(active: boolean): void {
    void this.bluetoothService.toggleSimulation(active);
  }

  onClose(): void {
    this.bluetoothService.toggleDeviceManager(false);
  }
}
