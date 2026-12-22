import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { WONDER_IDS, WonderId, wonderKey } from '../../engine/wonders';

/** The book of wonders: a page each, its picture there once the rider has met it on the road. */
@Component({
  selector: 'app-wonders-book',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './wonders-book.component.html',
  styleUrl: './wonders-book.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WondersBookComponent {
  readonly met = input.required<readonly WonderId[]>();

  readonly total = WONDER_IDS.length;
  readonly pages = computed(() =>
    WONDER_IDS.map((id) => ({
      id,
      key: `GRANDMA_GAME.WONDER_${wonderKey(id)}`,
      picture: `assets/ride/wonders/${id}.webp`,
      met: this.met().includes(id),
    })),
  );
}
