import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Group {
  id: string;
  name: string;
  coachId: string;
  athleteIds: string[];
  maxAthletes: number;
  createdAt: string;
}

@Injectable({
  providedIn: 'root',
})
export class GroupService {
  private apiUrl = `${environment.apiUrl}/api/groups`;
  private http = inject(HttpClient);

  getGroups(context = new HttpContext()): Observable<Group[]> {
    return this.http.get<Group[]>(this.apiUrl, { context });
  }

  createGroup(name: string, maxAthletes = 0): Observable<Group> {
    return this.http.post<Group>(this.apiUrl, { name, maxAthletes });
  }

  renameGroup(id: string, name: string): Observable<Group> {
    return this.http.put<Group>(`${this.apiUrl}/${id}`, { name });
  }

  deleteGroup(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  leaveGroup(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}/leave`);
  }
}
