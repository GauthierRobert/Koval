import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BarScrubDirective } from './bar-scrub.directive';

@Component({
  standalone: true,
  imports: [BarScrubDirective],
  template: `
    <div class="area" appBarScrub=".bar" (barScrub)="active.set($event)">
      @for (i of [0, 1, 2]; track i) {
        <div class="bar"></div>
      }
    </div>
  `,
})
class HostComponent {
  readonly active = signal<number | null>(null);
}

describe('BarScrubDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let area: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    area = fixture.nativeElement.querySelector('.area');
    // Three bars of 100 px, 2 px apart.
    area.querySelectorAll('.bar').forEach((bar, i) => {
      bar.getBoundingClientRect = () => ({ left: i * 102, right: i * 102 + 100 }) as DOMRect;
    });
  });

  const touch = (type: string, x: number, y = 0): Event => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { touches: [{ clientX: x, clientY: y }] });
    area.dispatchEvent(event);
    return event;
  };
  const active = (): number | null => fixture.componentInstance.active();

  it('follows a finger moving sideways, and keeps the page still', () => {
    touch('touchstart', 50);
    expect(active()).toBe(0);
    const move = touch('touchmove', 150);
    expect(active()).toBe(1);
    expect(move.defaultPrevented).toBe(true);
    touch('touchend', 150);
    expect(active()).toBeNull();
  });

  it('leaves a vertical move to the page', () => {
    touch('touchstart', 50);
    const move = touch('touchmove', 52, 40);
    expect(active()).toBeNull();
    expect(move.defaultPrevented).toBe(false);
    touch('touchmove', 150, 80);
    expect(active()).toBeNull();
  });

  it('keeps to the nearest bar beyond the ends', () => {
    touch('touchstart', -30);
    expect(active()).toBe(0);
    touch('touchmove', 900);
    expect(active()).toBe(2);
  });
});
