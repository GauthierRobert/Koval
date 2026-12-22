import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { TrainingType, WorkoutBlock } from '../../../../models/training.model';
import { formatDuration } from '../../../shared/format/format.utils';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnits, BuilderUnitsService } from '../builder-units.service';
import { computeMetrics } from '../model/builder-metrics';
import { TEMPLATES } from '../model/builder-presets';
import { shapeIcon } from '../model/builder-shapes';

/** A ready-made workout as offered in the empty state, for the current sport. */
interface TemplateView {
  key: string;
  nameKey: string;
  type: TrainingType;
  blocks: WorkoutBlock[];
  d: string;
  color: string;
  duration: string;
  tss: number;
}

const TEMPLATE_TYPE: Record<string, TrainingType> = {
  SWEET_SPOT: 'SWEET_SPOT',
  VO2: 'VO2MAX',
  ENDURANCE: 'ENDURANCE',
};

/** What an empty builder offers: a ready-made workout to start from, or typing one. */
@Component({
  selector: 'app-builder-templates',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './builder-templates.component.html',
  styleUrl: './builder-templates.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderTemplatesComponent {
  private state = inject(BuilderStateService);
  private translate = inject(TranslateService);

  /** Asks the page to switch to the text editor. */
  readonly writeText = output<void>();

  readonly templates$ = inject(BuilderUnitsService).units$.pipe(map(templateViews));

  /** Fills the builder with a ready-made workout, naming and typing it unless the user did. */
  use(template: TemplateView): void {
    this.state.replace(template.blocks);
    const { title, trainingType } = this.state.meta;
    this.state.updateMeta({
      title: title.trim() ? title : this.translate.instant(template.nameKey),
      trainingType: trainingType === 'MIXED' ? template.type : trainingType,
    });
  }
}

function templateViews(units: BuilderUnits): TemplateView[] {
  const swim = units.sport === 'SWIMMING';
  return TEMPLATES.filter((t) => t.key !== 'BLANK').map((t) => {
    const blocks = t.make(units.sport);
    const metrics = computeMetrics(blocks, units.secondsOf);
    const icon = shapeIcon(blocks, units.secondsOf);
    return {
      key: t.key,
      // Swims are set by distance: the same template reads 4×300, not 3×10.
      nameKey: `WORKOUT_BUILDER.${swim ? 'TEMPLATE_SWIM' : 'TEMPLATE'}.${t.key}`,
      type: TEMPLATE_TYPE[t.key],
      blocks,
      d: icon.d,
      color: units.colorOf(icon.pct ?? 60, units.legAt(-1)),
      duration: formatDuration(metrics.seconds),
      tss: metrics.tss,
    };
  });
}
