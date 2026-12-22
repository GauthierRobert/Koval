import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { OAuthClientItem, OAuthClientService } from '../../../services/oauth-client.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { SkillsService } from '../../../services/skills.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { loadState } from '../../../utils/load-state.util';
import { environment } from '../../../../environments/environment';
import { ConnectGuideComponent } from './connect-guide/connect-guide.component';
import { ConnectedAppsComponent } from './connected-apps/connected-apps.component';
import { PromptListComponent } from './prompt-list/prompt-list.component';
import { SkillsLibraryComponent } from './skills-library/skills-library.component';

/** AI assistants page: connect Claude (or any MCP client) to Koval, manage access, get skills. */
@Component({
  selector: 'app-oauth-clients',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    LoadErrorComponent,
    ConnectGuideComponent,
    ConnectedAppsComponent,
    PromptListComponent,
    SkillsLibraryComponent,
  ],
  templateUrl: './oauth-clients.component.html',
  styleUrl: './oauth-clients.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OAuthClientsComponent implements OnInit {
  private readonly oauthClientService = inject(OAuthClientService);
  private readonly skillsService = inject(SkillsService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  readonly clients$ = this.oauthClientService.clients$;
  readonly clientsFailed$ = this.oauthClientService.clientsFailed$;
  readonly revokingId$ = new BehaviorSubject<string | null>(null);

  readonly retrySkills$ = new Subject<void>();
  readonly skills$ = loadState(() => this.skillsService.getSkills(), this.retrySkills$);

  readonly mcpUrl = `${environment.apiUrl}/mcp/sse`;
  readonly skillsZipUrl = this.skillsService.getZipUrl();
  readonly skillDownloadUrl = (filename: string) => this.skillsService.getDownloadUrl(filename);

  ngOnInit(): void {
    this.loadClients();
  }

  loadClients(): void {
    this.oauthClientService.loadClients();
  }

  async revokeClient(client: OAuthClientItem): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('OAUTH_CLIENTS.REVOKE_CONFIRM_TITLE', {
        name: client.clientName,
      }),
      message: this.translate.instant('OAUTH_CLIENTS.REVOKE_CONFIRM_MESSAGE'),
      confirmLabel: this.translate.instant('OAUTH_CLIENTS.BTN_REVOKE'),
      danger: true,
    });
    if (!confirmed) return;
    this.revokingId$.next(client.id);
    this.oauthClientService.revokeClient(client.id).subscribe({
      next: () => {
        this.revokingId$.next(null);
        this.toast.show(
          this.translate.instant('SETTINGS.UNLINKED_TOAST', { name: client.clientName }),
          'success',
        );
      },
      error: () => this.revokingId$.next(null),
    });
  }
}
