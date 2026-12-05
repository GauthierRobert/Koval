import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { LowerCasePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LeafRowView } from '../model/builder-view';

import { IconComponent } from '../../../shared/icon/icon.component';

/** One block in the list: what it is, how long, how hard. Click to edit it. */
@Component({
  selector: 'app-builder-block-row',
  standalone: true,
  imports: [IconComponent, TranslatePipe, LowerCasePipe],
  templateUrl: './builder-block-row.component.html',
  styleUrl: './builder-block-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderBlockRowComponent {
  @Input({ required: true }) row!: LeafRowView;
  /** Steps inside a repeat are indented and cannot be repeated again. */
  @Input() nested = false;
  @Output() pick = new EventEmitter<void>();
  @Output() repeat = new EventEmitter<void>();
  @Output() duplicate = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();
}
