import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { StrokeType, SwimEquipment } from '../../../../models/training.model';

const STROKE_TYPES: StrokeType[] = [
  'FREESTYLE',
  'BACKSTROKE',
  'BREASTSTROKE',
  'BUTTERFLY',
  'IM',
  'KICK',
  'PULL',
  'DRILL',
  'CHOICE',
];

const SWIM_EQUIPMENT_OPTIONS: SwimEquipment[] = [
  'PULL_BUOY',
  'PADDLES',
  'FINS',
  'SNORKEL',
  'BAND',
  'KICKBOARD',
];

/** Swim-only block fields: stroke, send-off and equipment. */
@Component({
  selector: 'app-swim-block-fields',
  standalone: true,
  imports: [FormsModule, TranslatePipe],
  templateUrl: './swim-block-fields.component.html',
  styleUrl: './swim-block-fields.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwimBlockFieldsComponent {
  @Input() strokeType: StrokeType | null = null;
  @Input() equipment: SwimEquipment[] = [];
  @Input() sendOffSeconds: number | null = null;
  @Output() strokeTypeChange = new EventEmitter<StrokeType | null>();
  @Output() equipmentChange = new EventEmitter<SwimEquipment[]>();
  @Output() sendOffSecondsChange = new EventEmitter<number | null>();

  readonly STROKE_TYPES = STROKE_TYPES;
  readonly SWIM_EQUIPMENT_OPTIONS = SWIM_EQUIPMENT_OPTIONS;

  pickStroke(stroke: StrokeType): void {
    this.strokeType = this.strokeType === stroke ? null : stroke;
    this.strokeTypeChange.emit(this.strokeType);
  }

  isEquipmentSelected(item: SwimEquipment): boolean {
    return this.equipment.includes(item);
  }

  toggleEquipment(item: SwimEquipment): void {
    this.equipment = this.isEquipmentSelected(item)
      ? this.equipment.filter((e) => e !== item)
      : [...this.equipment, item];
    this.equipmentChange.emit(this.equipment);
  }

  get sendOffMin(): number {
    return Math.floor((this.sendOffSeconds ?? 0) / 60);
  }

  get sendOffSec(): number {
    return (this.sendOffSeconds ?? 0) % 60;
  }

  onSendOffChange(min: number | null, sec: number | null): void {
    const total = Math.max(0, min ?? 0) * 60 + Math.max(0, Math.min(59, sec ?? 0));
    this.sendOffSeconds = total > 0 ? total : null;
    this.sendOffSecondsChange.emit(this.sendOffSeconds);
  }

  /** Nudges the send-off by 5 s, the usual step on a pace clock. */
  stepSendOff(delta: number): void {
    const next = Math.max(0, (this.sendOffSeconds ?? 0) + delta);
    this.sendOffSeconds = next > 0 ? next : null;
    this.sendOffSecondsChange.emit(this.sendOffSeconds);
  }
}
