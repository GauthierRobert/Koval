import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ShellUiService } from '../../../services/shell-ui.service';
import { CoversShellDirective } from './covers-shell.directive';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoversShellDirective],
  template: `
    @if (first()) {
      <div appCoversShell></div>
    }
    @if (second()) {
      <div appCoversShell></div>
    }
  `,
})
class HostComponent {
  readonly first = signal(true);
  readonly second = signal(true);
}

describe('CoversShellDirective', () => {
  it('covers the shell until the last covering surface is gone', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const shell = TestBed.inject(ShellUiService);
    fixture.detectChanges();
    expect(shell.covered()).toBe(true);

    fixture.componentInstance.first.set(false);
    fixture.detectChanges();
    expect(shell.covered()).toBe(true);

    fixture.componentInstance.second.set(false);
    fixture.detectChanges();
    expect(shell.covered()).toBe(false);
  });

  it('closes the palette and the drawer it would hide', async () => {
    const shell = TestBed.inject(ShellUiService);
    shell.openPalette();
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(await firstValueFrom(shell.paletteOpen$)).toBe(false);
  });
});
