import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { TRAINING_TYPES, TrainingType } from '../../../../models/training.model';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { BuilderStateService } from '../builder-state.service';
import { BuilderSport } from '../model/builder-presets';

import { IconComponent } from '../../../shared/icon/icon.component';

const SPORTS: BuilderSport[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'];

/** What the workout is (title, sport, type, description) plus undo/redo and save. */
@Component({
  selector: 'app-builder-header',
  standalone: true,
  imports: [IconComponent, AsyncPipe, RouterLink, TranslatePipe, SportIconComponent],
  templateUrl: './builder-header.component.html',
  styleUrl: './builder-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderHeaderComponent {
  private state = inject(BuilderStateService);

  @Input() isEditing = false;
  @Input() saving = false;
  @Output() save = new EventEmitter<void>();

  readonly sports = SPORTS;
  readonly trainingTypes = TRAINING_TYPES;
  showDescription = false;

  readonly vm$ = combineLatest([this.state.meta$, this.state.blocks$, this.state.history$]).pipe(
    map(([meta, blocks, history]) => {
      const noTitle = !meta.title.trim();
      const noBlocks = blocks.length === 0;
      return {
        meta,
        history,
        canSave: !noTitle && !noBlocks,
        hint:
          noTitle && noBlocks
            ? 'BUILDER.SAVE_HINT_TITLE_AND_BLOCKS'
            : noTitle
              ? 'BUILDER.SAVE_HINT_TITLE'
              : noBlocks
                ? 'BUILDER.SAVE_HINT_BLOCKS'
                : null,
      };
    }),
  );

  setTitle(title: string): void {
    this.state.updateMeta({ title });
  }

  setSport(sportType: BuilderSport): void {
    this.state.updateMeta({ sportType });
  }

  setType(trainingType: string): void {
    this.state.updateMeta({ trainingType: trainingType as TrainingType });
  }

  setDescription(description: string): void {
    this.state.updateMeta({ description });
  }

  openDescription(): void {
    this.showDescription = true;
  }

  undo(): void {
    this.state.undo();
  }

  redo(): void {
    this.state.redo();
  }
}
