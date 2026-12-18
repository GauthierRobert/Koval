import { Directive, OnDestroy, OnInit, inject } from '@angular/core';
import { ShellUiService } from '../../../services/shell-ui.service';

/**
 * Marks a surface that covers the whole screen without being a dialog (the home-trainer
 * ride): while it is there the app shell behind is inert, so Tab, screen readers and the
 * shell's shortcuts stay on what is shown.
 *
 *   <div class="live-page fixed" appCoversShell>
 */
@Directive({
  selector: '[appCoversShell]',
  standalone: true,
})
export class CoversShellDirective implements OnInit, OnDestroy {
  private readonly shell = inject(ShellUiService);

  ngOnInit(): void {
    this.shell.cover(this);
  }

  ngOnDestroy(): void {
    this.shell.uncover(this);
  }
}
