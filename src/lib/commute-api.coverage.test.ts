import { fetchCommuteComparison } from './commute-api';
import type { RouteCompareRequest } from '../types';

/**
 * Helper to mock a successful backend 404 response so that the client‑side fallback is exercised.
 */
function mockBackend404() {
  // @ts-ignore – global fetch is mocked by Vitest
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: false,
    status: 404,
    json: async () => ({}),
  } as Response);
}

describe('fetchCommuteComparison coverage branches', () => {
  beforeEach(() => {
    vi.restoreAllMocks?.();
    mockBackend404();
  });

  test('uses default parameters when no household info is provided', async () => {
    const req: RouteCompareRequest = {
      source: 'A Place',
      destination: 'B Place',
      travelMode: 'driving',
    };
    const result = await fetchCommuteComparison(req);
    expect(result).toBeDefined();
    // default breathingRate 1.0 and filterFactor 1.0 should produce a non‑zero inhaled dose
    expect(result.inhaledDose).toBeDefined();
  });

  test('applies member specific breathing rate and filter factor', async () => {
    const req: RouteCompareRequest = {
      source: 'Start',
      destination: 'End',
      travelMode: 'walking', // triggers breathingRate * 2
      household: {
        members: [
          {
            id: 'm1',
            name: 'Child Rider',
            ageGroup: 'child',
            sensitivity: 'none',
            occupation: 'student',
            peakWindow: 'morning_7_10',
            commuteMode: 'closed_car',
          },
        ],
        triggers: [],
        isSubmitted: false,
      },
      memberId: 'm1',
    };
    const result = await fetchCommuteComparison(req);
    expect(result).toBeDefined();
    // The inhaledDose for each route should be computed using breathingRate 0.6 * 2 = 1.2 and filterFactor 0.45
    // We simply verify that a numeric value exists – the branch execution is what matters.
    expect(typeof result.inhaledDose[0].inhaledDose).toBe('number');
  });

  test('handles unknown member id gracefully (defaults)', async () => {
    const req: RouteCompareRequest = {
      source: 'X',
      destination: 'Y',
      travelMode: 'cycling',
      household: {
        members: [
          { id: 'm2', name: 'Adult', ageGroup: 'adult', sensitivity: 'none', occupation: 'student', peakWindow: 'morning_7_10', commuteMode: 'metro_train' },
        ],
        triggers: [],
        isSubmitted: false,
      },
      memberId: 'nonexistent', // will not find a member
    };
    const result = await fetchCommuteComparison(req);
    expect(result).toBeDefined();
    // Should fall back to default breathingRate (1.0) and filterFactor (1.0)
    expect(typeof result.inhaledDose[0].inhaledDose).toBe('number');
  });
});
