import { ChangeDetectionStrategy, Component, inject, OnDestroy } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { NotationErrorPipe } from '../../../shared/format/server-text.pipes';
import { BuilderStateService } from '../builder-state.service';
import { BuilderTextService } from '../builder-text.service';
import { blocksToNotation, hasDetailsNotationDrops } from '../model/builder-notation';

const SYNTAX: { code: string; key: string }[] = [
  { code: '10min 85%', key: 'STEADY' },
  { code: '10min W60% · 10min C50%', key: 'WARM_COOL' },
  { code: '10min 60>90%', key: 'RAMP' },
  { code: '5x(3min 115% - 3min 50%)', key: 'REPEAT' },
  { code: '3x(10min 95%) r3min', key: 'REST' },
  { code: '2min P', key: 'PAUSE' },
  { code: '60min Z2 · 20min 250W', key: 'ZONE' },
  { code: '20min 4:30/km · 100m 1:45/100m', key: 'PACE' },
  { code: '8x(50m DRILL +fins /1:10)', key: 'SWIM' },
  { code: '2min T2', key: 'BRICK' },
  { code: '20min 95% "Seuil" {seated}', key: 'LABEL' },
  { code: '400m 80% · 1h 70%@90', key: 'UNITS' },
];

/**
 * The workout as text. Typing rebuilds the blocks (see {@link BuilderTextService}); editing blocks
 * rewrites the text.
 */
@Component({
  selector: 'app-builder-text-editor',
  standalone: true,
  imports: [AsyncPipe, NotationErrorPipe, TranslatePipe],
  templateUrl: './builder-text-editor.component.html',
  styleUrl: './builder-text-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderTextEditorComponent implements OnDestroy {
  private readonly state = inject(BuilderStateService);
  readonly typing = inject(BuilderTextService);

  readonly syntax = SYNTAX;

  readonly vm$ = combineLatest([this.state.blocks$, this.typing.text$]).pipe(
    map(([blocks, { draft, status }]) => ({
      text: draft ?? blocksToNotation(blocks),
      status,
      hasBlocks: blocks.length > 0,
      dropsDetails: draft === null && hasDetailsNotationDrops(blocks),
    })),
  );

  ngOnDestroy(): void {
    this.typing.settle();
  }
}
