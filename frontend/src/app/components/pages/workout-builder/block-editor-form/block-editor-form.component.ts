import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { StrokeType, SwimEquipment, WorkoutBlock } from '../../../../models/training.model';
import { getBlockTypeColor } from '../../../shared/block-helpers/block-helpers';
import { legSportAt } from '../../../shared/workout-sheet/brick-legs.utils';
import { LegSport } from '../../../shared/workout-sheet/workout-sheet.model';
import { SportType } from '../../../../services/zone';
import { BlockEditFormState, buildBlockFromForm } from '../workout-builder-helpers';
import { BlockPreviewComponent } from '../block-preview/block-preview.component';
import { BlockAmountPicksComponent } from '../block-amount-picks/block-amount-picks.component';
import { SwimBlockFieldsComponent } from '../swim-block-fields/swim-block-fields.component';

type BlockType = WorkoutBlock['type'];

const LEG_SPORTS: string[] = ['CYCLING', 'RUNNING', 'SWIMMING'];

@Component({
  selector: 'app-block-editor-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    BlockPreviewComponent,
    BlockAmountPicksComponent,
    SwimBlockFieldsComponent,
  ],
  templateUrl: './block-editor-form.component.html',
  styleUrl: './block-editor-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockEditorFormComponent {
  @Input() editType: BlockType = 'STEADY';
  @Input() editLabel = '';
  @Input() editDurationMin = 5;
  @Input() editDurationSec = 0;
  @Input() editDistanceMeters: number | null = null;
  @Input() editIntensity: number | null = 75;
  @Input() editIntensityStart: number | null = null;
  @Input() editIntensityEnd: number | null = null;
  @Input() editCadence: number | null = null;
  @Input() editZone = '';
  @Input() editStrokeType: StrokeType | null = null;
  @Input() editEquipment: SwimEquipment[] = [];
  @Input() editSendOffSeconds: number | null = null;
  @Input() selectedBlockIndex = -1;
  @Input() BLOCK_TYPES: BlockType[] = [];
  @Input() sportType = 'CYCLING';
  /** Top-level blocks of the workout, used to tell which leg of a brick the block belongs to. */
  @Input() blocks: WorkoutBlock[] = [];

  @Output() editTypeChange = new EventEmitter<BlockType>();
  @Output() editLabelChange = new EventEmitter<string>();
  @Output() editDurationMinChange = new EventEmitter<number>();
  @Output() editDurationSecChange = new EventEmitter<number>();
  @Output() editDistanceMetersChange = new EventEmitter<number | null>();
  @Output() editIntensityChange = new EventEmitter<number | null>();
  @Output() editIntensityStartChange = new EventEmitter<number | null>();
  @Output() editIntensityEndChange = new EventEmitter<number | null>();
  @Output() editCadenceChange = new EventEmitter<number | null>();
  @Output() editZoneChange = new EventEmitter<string>();
  @Output() editStrokeTypeChange = new EventEmitter<StrokeType | null>();
  @Output() editEquipmentChange = new EventEmitter<SwimEquipment[]>();
  @Output() editSendOffSecondsChange = new EventEmitter<number | null>();

  @Output() add = new EventEmitter<void>();
  @Output() update = new EventEmitter<void>();
  @Output() deselect = new EventEmitter<void>();

  private previewKey = '';
  private previewValue: { block: WorkoutBlock; sport: LegSport | null } | null = null;

  isRamp(): boolean {
    return this.editType === 'RAMP';
  }

  hideIntensity(): boolean {
    return this.editType === 'FREE' || this.editType === 'PAUSE';
  }

  showSwimFields(): boolean {
    return (
      this.legSport === 'SWIMMING' && this.editType !== 'PAUSE' && this.editType !== 'TRANSITION'
    );
  }

  /** Sport the edited block is done in; for a brick, the leg inferred from its transitions. */
  get legSport(): LegSport | null {
    if (this.editType === 'TRANSITION') return null;
    if (LEG_SPORTS.includes(this.sportType)) return this.sportType as LegSport;
    if (this.sportType !== 'BRICK') return null;
    return legSportAt(this.blocks, this.selectedBlockIndex);
  }

  /** The block as the form describes it, stable between checks so the preview only reacts to edits. */
  get previewInput(): { block: WorkoutBlock; sport: LegSport | null } | null {
    const sport = this.legSport;
    const block = buildBlockFromForm(this.formState(), (sport ?? 'CYCLING') as SportType);
    const key = JSON.stringify([block, sport]);
    if (key !== this.previewKey) {
      this.previewKey = key;
      this.previewValue = { block, sport };
    }
    return this.previewValue;
  }

  blockColor(block: { type: string }): string {
    return getBlockTypeColor(block.type, this.sportType);
  }

  onTypeSelect(t: BlockType): void {
    this.editType = t;
    this.editTypeChange.emit(t);
  }

  onDurationPick(seconds: number): void {
    this.editDurationMin = Math.floor(seconds / 60);
    this.editDurationSec = seconds % 60;
    this.editDistanceMeters = null;
    this.editDurationMinChange.emit(this.editDurationMin);
    this.editDurationSecChange.emit(this.editDurationSec);
    this.editDistanceMetersChange.emit(null);
  }

  onDistancePick(meters: number): void {
    this.editDistanceMeters = meters;
    this.editDurationMin = 0;
    this.editDurationSec = 0;
    this.editDistanceMetersChange.emit(meters);
    this.editDurationMinChange.emit(0);
    this.editDurationSecChange.emit(0);
  }

  private formState(): BlockEditFormState {
    return {
      editType: this.editType,
      editLabel: this.editLabel,
      editDurationMin: this.editDurationMin,
      editDurationSec: this.editDurationSec,
      editDistanceMeters: this.editDistanceMeters,
      editIntensity: this.editIntensity,
      editIntensityStart: this.editIntensityStart,
      editIntensityEnd: this.editIntensityEnd,
      editCadence: this.editCadence,
      editZone: this.editZone,
      editStrokeType: this.editStrokeType,
      editEquipment: this.editEquipment,
      editSendOffSeconds: this.editSendOffSeconds,
    };
  }
}
