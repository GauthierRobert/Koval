import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { initialsOf } from '../coach-dashboard.utils';

/**
 * Round athlete avatar: the profile picture when there is one (and it loads),
 * otherwise the initials on an accent tint. Decorative: the name is always
 * written next to it, so it is hidden from assistive technology.
 */
@Component({
  selector: 'app-coach-avatar',
  standalone: true,
  template: `
    @if (picture() && !failed()) {
      <img [src]="picture()" alt="" loading="lazy" (error)="failed.set(true)" />
    } @else {
      <span class="initials">{{ initials() }}</span>
    }
  `,
  styles: `
    :host {
      --avatar-size: 36px;
      width: var(--avatar-size);
      height: var(--avatar-size);
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--radius-circle);
      background: var(--accent-hover);
      color: color-mix(in oklch, var(--accent-text) 80%, var(--text-color));
      overflow: hidden;
      user-select: none;
    }
    :host([size='sm']) {
      --avatar-size: 28px;
    }
    :host([size='lg']) {
      --avatar-size: 56px;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .initials {
      font-family: var(--font-display);
      font-weight: var(--weight-bold);
      font-size: calc(var(--avatar-size) * 0.38);
      letter-spacing: var(--tracking-snug);
    }
  `,
  host: { 'aria-hidden': 'true', '[attr.size]': 'size()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachAvatarComponent {
  readonly name = input<string | null | undefined>('');
  readonly picture = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'md' | 'lg'>('md');

  readonly failed = signal(false);
  readonly initials = computed(() => initialsOf(this.name()));
}
