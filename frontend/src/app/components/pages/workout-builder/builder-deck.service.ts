import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ShapeKey } from './model/builder-shapes';

/**
 * The shape picked up from the deck (tap a shape, then tap a slot in the list). Page-scoped,
 * shared by the deck and the block list.
 */
@Injectable()
export class BuilderDeckService {
  private readonly held = new BehaviorSubject<ShapeKey | null>(null);
  readonly held$ = this.held.asObservable();

  get current(): ShapeKey | null {
    return this.held.value;
  }

  toggle(key: ShapeKey): void {
    this.held.next(this.held.value === key ? null : key);
  }

  clear(): void {
    if (this.held.value) this.held.next(null);
  }
}
