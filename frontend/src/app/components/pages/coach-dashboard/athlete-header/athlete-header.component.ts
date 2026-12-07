import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { AthleteCompliance } from '../../../../services/coach-planning.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CloseOnEscapeDirective } from '../../../shared/close-on-escape/close-on-escape.directive';
import { CoachAvatarComponent } from '../coach-avatar/coach-avatar.component';
import { ComplianceRingComponent } from '../compliance-ring/compliance-ring.component';
import { AthleteMetrics, FormState, formState } from '../coach-dashboard.utils';

const FORM_LABEL_KEY: Record<FormState, string> = {
  fresh: 'COACH_DASHBOARD.CONDITION_FRESH',
  neutral: 'COACH_DASHBOARD.CONDITION_NEUTRAL',
  tired: 'COACH_DASHBOARD.CONDITION_TIRED',
};

/**
 * Top of an open athlete: back to the roster (phones), identity and groups, the
 * actions (assign is the primary one, the rarer ones sit in a "more" menu) and a
 * strip of the numbers a coach checks first: fitness, fatigue, form, FTP and the week.
 */
@Component({
  selector: 'app-athlete-header',
  standalone: true,
  imports: [
    DecimalPipe,
    TranslatePipe,
    IconComponent,
    CloseOnEscapeDirective,
    CoachAvatarComponent,
    ComplianceRingComponent,
  ],
  templateUrl: './athlete-header.component.html',
  styleUrl: './athlete-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AthleteHeaderComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  @Input({ required: true }) athlete!: User;
  @Input() metrics: AthleteMetrics | null = null;
  @Input() compliance: AthleteCompliance | undefined;

  @Output() back = new EventEmitter<void>();
  @Output() assign = new EventEmitter<void>();
  @Output() messageAthlete = new EventEmitter<void>();
  @Output() share = new EventEmitter<void>();
  @Output() copyWeek = new EventEmitter<void>();
  @Output() removeGroup = new EventEmitter<string>();

  readonly menuOpen = signal(false);
  readonly formState = formState;
  readonly formLabelKey = FORM_LABEL_KEY;

  get name(): string {
    return this.athlete.displayName || this.athlete.alias || '';
  }

  get wattsPerKg(): number | null {
    const { ftp, weightKg } = this.athlete;
    return ftp && weightKg ? ftp / weightKg : null;
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  pick(action: 'share' | 'copyWeek'): void {
    this.menuOpen.set(false);
    this[action].emit();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    const menu = (this.host.nativeElement as HTMLElement).querySelector('.more');
    if (menu && !menu.contains(event.target as Node)) this.menuOpen.set(false);
  }
}
