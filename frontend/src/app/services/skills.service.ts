import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';

export interface SkillSummary {
  filename: string;
  name: string;
  description: string;
}

@Injectable({ providedIn: 'root' })
export class SkillsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/skills`;

  /** Without an error toast: the skills section says itself that they could not be loaded. */
  getSkills(): Observable<SkillSummary[]> {
    const context = new HttpContext().set(SILENT_ERRORS, true);
    return this.http.get<SkillSummary[]>(this.apiUrl, { context });
  }

  getDownloadUrl(skillName: string): string {
    return `${this.apiUrl}/${skillName}.zip`;
  }

  getZipUrl(): string {
    return `${this.apiUrl}/koval-skills.zip`;
  }
}
