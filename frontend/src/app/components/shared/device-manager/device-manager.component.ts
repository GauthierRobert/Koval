import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { A11yModule } from '@angular/cdk/a11y';
import { combineLatest } from 'rxjs';
import { BluetoothService } from '../../../services/bluetooth.service';
import {
  ConnectionStatus,
  DEVICE_ROLES,
  DeviceConnectionState,
  DeviceRole,
} from '../../../models/bluetooth-types.model';

interface RoleView {
  role: DeviceRole;
  icon: string;
  nameKey: string;
}

const ROLE_VIEWS: Record<DeviceRole, RoleView> = {
  trainer: { role: 'trainer', icon: '🚲', nameKey: 'DEVICE_MANAGER.DEVICE_SMART_TRAINER' },
  heartRate: {
    role: 'heartRate',
    icon: '❤️',
    nameKey: 'DEVICE_MANAGER.DEVICE_HEART_RATE_MONITOR',
  },
  powerMeter: { role: 'powerMeter', icon: '⚡', nameKey: 'DEVICE_MANAGER.DEVICE_POWER_METER' },
  cadence: { role: 'cadence', icon: '🔄', nameKey: 'DEVICE_MANAGER.DEVICE_CADENCE_SENSOR' },
};

const BUSY: ReadonlySet<ConnectionStatus> = new Set(['scanning', 'connecting']);
const LINKED: ReadonlySet<ConnectionStatus> = new Set(['connected', 'reconnecting']);

@Component({
  selector: 'app-device-manager',
  standalone: true,
  imports: [CommonModule, TranslatePipe, A11yModule],
  templateUrl: './device-manager.component.html',
  styleUrl: './device-manager.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceManagerComponent {
  private bluetoothService = inject(BluetoothService);

  readonly roles = DEVICE_ROLES.map((r) => ROLE_VIEWS[r]);
  readonly isSupported = this.bluetoothService.isSupported;
  readonly vm$ = combineLatest({
    devices: this.bluetoothService.devices$,
    erg: this.bluetoothService.ergState$,
    simulating: this.bluetoothService.simulating$,
  });

  statusKey(state: DeviceConnectionState): string {
    return 'DEVICE_MANAGER.STATUS_' + state.status.toUpperCase();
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

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.onClose();
  }
}
