import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ModalStackService } from '../../shared/modal-shell/modal-stack.service';
import { FocusWhenDirective } from './focus-when.directive';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusWhenDirective],
  template: `
    <button id="outside" type="button">Outside</button>
    <section id="surface" [appFocusWhen]="shown()">
      <button id="inside" type="button">Inside</button>
    </section>
  `,
})
class HostComponent {
  readonly shown = signal(false);
}

function mount() {
  const fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const el = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLElement;
  const show = async () => {
    fixture.componentInstance.shown.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { fixture, el, show };
}

describe('FocusWhenDirective', () => {
  afterEach(() => document.body.querySelectorAll('[ng-version]').forEach((n) => n.remove()));

  it('takes the focus when its surface appears', async () => {
    const { el, show } = mount();
    el('outside').focus();
    await show();
    expect(document.activeElement).toBe(el('surface'));
  });

  it('leaves the focus where it is inside the surface', async () => {
    const { el, show } = mount();
    el('inside').focus();
    await show();
    expect(document.activeElement).toBe(el('inside'));
  });

  it('does not pull the focus out of an open dialog', async () => {
    const { el, show } = mount();
    const dialog = TestBed.inject(ModalStackService).register({
      dismiss: () => undefined,
      history: false,
      lockScroll: false,
    });
    el('outside').focus();
    await show();
    expect(document.activeElement).toBe(el('outside'));
    dialog.release();
  });
});
