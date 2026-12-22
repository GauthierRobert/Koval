import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FitExportService } from '../../../services/fit-export.service';
import { SavedSession } from '../../../services/history.service';
import { MetricsService } from '../../../services/metrics.service';
import { StravaSyncService } from '../../../services/strava-sync.service';
import { SessionFileService } from './session-file.service';

describe('SessionFileService', () => {
  const stored = new ArrayBuffer(8);
  const metrics = { downloadStoredFit: vi.fn(() => of(stored)) };
  const strava = { buildFit: vi.fn(() => of(undefined)) };
  const fitExport = { saveFile: vi.fn(), exportSession: vi.fn() };
  const session = (extra: Partial<SavedSession>) =>
    ({ id: 's1', title: 'Ride', date: new Date(), ...extra }) as SavedSession;
  const download = (s: SavedSession) => TestBed.inject(SessionFileService).download(s).subscribe();

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: MetricsService, useValue: metrics },
        { provide: StravaSyncService, useValue: strava },
        { provide: FitExportService, useValue: fitExport },
      ],
    });
  });

  it('gives the recorded file, not a summary built again', () => {
    download(session({ fitFileId: 'f1' }));
    expect(fitExport.saveFile).toHaveBeenCalledWith(stored, 'Ride');
    expect(fitExport.exportSession).not.toHaveBeenCalled();
    expect(strava.buildFit).not.toHaveBeenCalled();
  });

  it('builds the file of a Strava activity first when there is none', () => {
    download(session({ stravaActivityId: '42' }));
    expect(strava.buildFit).toHaveBeenCalledWith('s1');
    expect(fitExport.saveFile).toHaveBeenCalledWith(stored, 'Ride');
  });

  it('gives the totals of an activity logged by hand', () => {
    download(session({}));
    expect(fitExport.exportSession).toHaveBeenCalled();
    expect(metrics.downloadStoredFit).not.toHaveBeenCalled();
  });
});
