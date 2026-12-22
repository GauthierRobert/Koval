import { SportType, ZoneReferenceType } from '../../../services/zone';

export interface ZoneReferenceOption {
  value: ZoneReferenceType;
  label: string;
}

const option = (value: ZoneReferenceType): ZoneReferenceOption => ({
  value,
  label: `ZONE_MANAGER.REF_${value}_LABEL`,
});

const SHARED = (['THRESHOLD_HR', 'MAX_HR', 'CUSTOM'] as const).map(option);

/** What the zones of a sport can be a percentage of; the first one is used for a new system. */
export const REFERENCES_BY_SPORT: Record<SportType, ZoneReferenceOption[]> = {
  CYCLING: [option('FTP'), option('VO2MAX_POWER'), ...SHARED],
  RUNNING: [
    option('THRESHOLD_PACE'),
    option('VO2MAX_PACE'),
    option('PACE_5K'),
    option('PACE_10K'),
    option('PACE_HALF_MARATHON'),
    option('PACE_MARATHON'),
    ...SHARED,
  ],
  SWIMMING: [option('CSS'), ...SHARED],
};

/** Translation key of a reference's name. */
export const referenceLabelKey = (type: ZoneReferenceType): string => option(type).label;
