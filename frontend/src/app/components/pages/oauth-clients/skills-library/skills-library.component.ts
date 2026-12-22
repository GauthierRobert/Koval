import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SkillSummary } from '../../../../services/skills.service';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { IconComponent } from '../../../shared/icon/icon.component';

/** Downloadable Koval skill playbooks for Claude, shown as a grid of tiles. */
@Component({
  selector: 'app-skills-library',
  standalone: true,
  imports: [TranslatePipe, IconComponent, LoadErrorComponent],
  templateUrl: './skills-library.component.html',
  styleUrl: './skills-library.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillsLibraryComponent {
  /** Null while loading. */
  readonly skills = input.required<SkillSummary[] | null>();
  readonly failed = input(false);
  readonly retry = output<void>();
  readonly zipUrl = input.required<string>();
  readonly downloadUrl = input.required<(filename: string) => string>();
}
