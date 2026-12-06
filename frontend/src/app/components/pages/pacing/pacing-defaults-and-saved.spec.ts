import { describe, expect, it } from 'vitest';
import { PacingContext, PacingPlanResponse } from '../../../services/pacing.service';
import {
  defaultPlanLabel,
  SavedPacingPlan,
  summaryOnly,
} from '../../../services/pacing-plans.service';
import {
  applyContextDefaults,
  fatigueResistanceHint,
  windDirectionHint,
  windHint,
} from './pacing-page.helpers';
import { inputFacts } from './pacing-results/pacing-results.facts';
import { slug } from './pacing-saved-plan.store';
import { savedPlanTotalTime } from './saved-pacing-plans/saved-pacing-plans.component';

const context = (over: Partial<PacingContext> = {}): PacingContext => ({
  fatigueResistance: 0.67,
  fatigueResistanceSource: 'FRI',
  fri: 0.8,
  friLevel: 'excellent',
  windSpeedKmh: 17.6,
  windDirectionDeg: 271.6,
  windSource: 'FORECAST',
  raceDate: '2026-06-14',
  ...over,
});

const emptyPlan: PacingPlanResponse = {
  bikeSegments: null,
  runSegments: null,
  bikeSummary: null,
  runSummary: null,
  swimSummary: null,
  bikeRouteCoordinates: null,
  runRouteCoordinates: null,
};

describe('pacing context defaults', () => {
  it('fills empty fatigue resistance and wind from the context', () => {
    const profile = applyContextDefaults({ bikeType: 'TT' }, context());
    expect(profile.fatigueResistance).toBe(0.67);
    expect(profile.windSpeedKmh).toBe(18);
    expect(profile.windDirectionDeg).toBe(272);
    expect(profile.bikeType).toBe('TT');
  });

  it('keeps a wind direction the athlete set, and leaves it empty without a forecast direction', () => {
    expect(applyContextDefaults({ windDirectionDeg: 90 }, context()).windDirectionDeg).toBe(90);
    expect(
      applyContextDefaults({}, context({ windDirectionDeg: undefined })).windDirectionDeg,
    ).toBeUndefined();
    expect(
      applyContextDefaults({}, context({ windSource: 'UNAVAILABLE' })).windDirectionDeg,
    ).toBeUndefined();
    expect(applyContextDefaults({}, context({ windDirectionDeg: 359.7 })).windDirectionDeg).toBe(0);
  });

  it('explains the wind direction default', () => {
    expect(windDirectionHint(context())).toEqual({
      key: 'PACING.HINT_WIND_DIRECTION_FORECAST',
      params: { deg: 272 },
    });
    expect(windDirectionHint(null).key).toBe('PACING.HINT_WIND_DIRECTION_ANY');
  });

  it('keeps values the athlete already set', () => {
    const profile = applyContextDefaults({ fatigueResistance: 0.3, windSpeedKmh: 5 }, context());
    expect(profile.fatigueResistance).toBe(0.3);
    expect(profile.windSpeedKmh).toBe(5);
  });

  it('leaves wind empty without a forecast', () => {
    const profile = applyContextDefaults(
      {},
      context({ windSource: 'UNAVAILABLE', windSpeedKmh: undefined }),
    );
    expect(profile.windSpeedKmh).toBeUndefined();
  });

  it('explains where the defaults come from', () => {
    expect(fatigueResistanceHint(context())).toEqual({
      key: 'PACING.HINT_FATIGUE_FROM_FRI',
      params: { fri: '0.80' },
    });
    expect(fatigueResistanceHint(null).key).toBe('PACING.HINT_FATIGUE_DEFAULT');
    expect(windHint(context())).toEqual({ key: 'PACING.HINT_WIND_FORECAST', params: { kmh: 18 } });
    expect(windHint(context({ windSource: 'UNAVAILABLE' })).key).toBe(
      'PACING.HINT_WIND_UNAVAILABLE',
    );
    expect(windHint(null).key).toBe('PACING.HINT_WIND_CALM');
  });

  it('lists fatigue resistance and wind among the plan inputs', () => {
    const facts = inputFacts(
      'BIKE',
      { ftp: 250, fatigueResistance: 0.6, windSpeedKmh: 12 },
      emptyPlan,
      null,
      null,
    );
    const keys = facts.map((f) => f.key);
    expect(keys).toContain('PACING.RESULTS.FACT_FATIGUE_RESISTANCE');
    expect(facts.find((f) => f.key === 'PACING.RESULTS.FACT_WIND')?.params).toEqual({ kmh: 12 });
    const directed = inputFacts(
      'BIKE',
      { ftp: 250, windSpeedKmh: 12, windDirectionDeg: 270 },
      emptyPlan,
      null,
      null,
    );
    expect(directed.find((f) => f.key === 'PACING.RESULTS.FACT_WIND_FROM')?.params).toEqual({
      kmh: 12,
      deg: 270,
    });
    expect(
      inputFacts('SWIM', { fatigueResistance: 0.6 }, emptyPlan, null, null).map((f) => f.key),
    ).not.toContain('PACING.RESULTS.FACT_FATIGUE_RESISTANCE');
  });
});

describe('saved pacing plans', () => {
  it('builds a default label and a file-name-safe slug', () => {
    expect(defaultPlanLabel('Nice 70.3', 'Bike', 'Pacing plan')).toBe('Nice 70.3 · Bike');
    expect(defaultPlanLabel('  ', 'Run', 'Pacing plan')).toBe('Pacing plan · Run');
    expect(slug('Côte d’Azur · Vélo')).toBe('Cote-d-Azur-Velo');
    expect(slug('···')).toBe('pacing-plan');
  });

  it('keeps summaries only for list entries', () => {
    const plan = { ...emptyPlan, bikeSegments: [], bikeRouteCoordinates: [] };
    const summary = summaryOnly(plan);
    expect(summary.bikeSegments).toBeNull();
    expect(summary.bikeRouteCoordinates).toBeNull();
  });

  it('sums leg times for the finish estimate', () => {
    const leg = (t: number) => ({
      totalDistance: 1,
      estimatedTotalTime: t,
      totalCalories: 0,
      nutritionPlan: '',
    });
    const saved = {
      plan: { ...emptyPlan, swimSummary: leg(1800), bikeSummary: leg(9000), runSummary: leg(5400) },
    } as SavedPacingPlan;
    expect(savedPlanTotalTime(saved)).toBe(16200);
    expect(savedPlanTotalTime({ plan: emptyPlan } as SavedPacingPlan)).toBeNull();
  });
});
