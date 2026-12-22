import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { TRAINING_TYPES, TrainingType } from '../../../../models/training.model';
import { RovingRadiosDirective } from '../../../shared/roving-radios/roving-radios.directive';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { BuilderStateService } from '../builder-state.service';
import { BuilderSport } from '../model/builder-presets';

import { IconComponent } from '../../../shared/icon/icon.component';

const SPORTS: BuilderSport[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'];

/** What the workout is (title, sport, type, description) and save. */
@Component({
  selector: 'app-builder-header',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    RouterLink,
    TranslatePipe,
    RovingRadiosDirective,
    SportIconComponent,
  ],
  templateUrl: './builder-header.component.html',
  styleUrl: './builder-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderHeaderComponent {
  private state = inject(BuilderStateService);

  @Input() isEditing = false;
  @Input() saving = false;
  @Output() save = new EventEmitter<void>();

  @ViewChild('titleField') private titleField?: ElementRef<HTMLInputElement>;
  /** Save was asked for while something was missing: the hint becomes what to fix. */
  tried = false;

  readonly sports = SPORTS;
  readonly trainingTypes = TRAINING_TYPES;
  showDescription = false;

  readonly vm$ = combineLatest([this.state.meta$, this.state.blocks$]).pipe(
    map(([meta, blocks]) => {
      const noTitle = !meta.title.trim();
      const noBlocks = blocks.length === 0;
      return {
        meta,
        noTitle,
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

  onSave(noTitle: boolean, hint: string | null): void {
    this.tried = !!hint;
    if (hint) {
      if (noTitle) this.titleField?.nativeElement.focus();
      return;
    }
    this.save.emit();
  }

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
}
