import { describe, expect, it } from 'vitest';
import { basisText, fuelText } from './pacing-results.format';

describe('backend sentences shown in the user’s language', () => {
  it('reads the fuel line of a bike and a run plan', () => {
    expect(fuelText('232g carbs over 173 min (~80g/hr)')?.params).toEqual({
      grams: '232',
      rate: '80',
    });
    expect(fuelText('75g carbs + electrolytes over 90 min (~50g/hr)')?.params).toEqual({
      grams: '75',
      rate: '50',
    });
    expect(fuelText('Drink to thirst')).toBeNull();
    expect(fuelText(undefined)).toBeNull();
  });

  it('keeps the target pace', () => {
    expect(basisText('4:10 /km for 21km')?.params).toEqual({ pace: '4:10 /km' });
    expect(basisText('1:40 /100m for 1900m swim')?.params).toEqual({ pace: '1:40 /100 m' });
    expect(basisText(null)).toBeNull();
  });
});
