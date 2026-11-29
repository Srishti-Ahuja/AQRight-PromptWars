import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchCommuteComparison } from './commute-api';
import type { RouteCompareRequest } from '../types';

let originalFetch: any;

beforeEach(() => {
  vi.clearAllMocks();
  originalFetch = globalThis.fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('geocodeQuery preset handling', () => {
  it('uses preset and does not call fetch', async () => {
    const req: RouteCompareRequest = {
      source: 'Anand Vihar, Delhi',
      destination: 'Connaught Place, Delhi',
      travelMode: 'driving',
    };
    globalThis.fetch = vi.fn(() => {
      throw new Error('Fetch should not be called for preset');
    });
    const result = await fetchCommuteComparison(req);
    expect(result.sourceResolved).toContain('Anand Vihar');
    expect(result.destinationResolved).toContain('Connaught Place');
  });
});

describe('geocodeQuery Open‑Meteo fallback', () => {
  it('queries Open‑Meteo when no preset matches', async () => {
    const mockGeocode = {
      results: [{ name: 'Test City', admin1: 'Test State', latitude: 12.34, longitude: 56.78 }],
    };
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(mockGeocode) });
      }
      if (url.includes('router.project-osrm.org')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              routes: [
                {
                  geometry: { type: 'LineString', coordinates: [[56.78, 12.34], [56.78, 12.34]] },
                  distance: 1000,
                  duration: 600,
                },
              ],
            }),
        });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ current: { pm2_5: 100, pm10: 150, nitrogen_dioxide: 50 } }),
        });
      }
      return Promise.reject(new Error('Unexpected URL ' + url));
    });
    globalThis.fetch = fetchMock;
    const req: RouteCompareRequest = {
      source: 'Unknown Place',
      destination: 'Another Place',
      travelMode: 'driving',
    };
    const result = await fetchCommuteComparison(req);
    expect(result.sourceResolved).toContain('Test City');
    expect(result.destinationResolved).toContain('Test City');
  });
});

describe('geocodeQuery Nominatim fallback', () => {
  it('falls back to Nominatim when Open‑Meteo yields empty results', async () => {
    const nominatimResult = [
      { display_name: 'Fallback City, State, Country', lat: '23.45', lon: '67.89' },
    ];
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('geocoding-api.open-meteo.com')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [] }) });
      }
      if (url.includes('nominatim.openstreetmap.org')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(nominatimResult) });
      }
      if (url.includes('router.project-osrm.org')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              routes: [
                {
                  geometry: { type: 'LineString', coordinates: [[67.89, 23.45], [67.89, 23.45]] },
                  distance: 1000,
                  duration: 600,
                },
              ],
            }),
        });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ current: { pm2_5: 110, pm10: 160, nitrogen_dioxide: 55 } }),
        });
      }
      return Promise.reject(new Error('Unexpected URL ' + url));
    });
    globalThis.fetch = fetchMock;
    const req: RouteCompareRequest = {
      source: 'Nowhere',
      destination: 'Somewhere Else',
      travelMode: 'driving',
    };
    const result = await fetchCommuteComparison(req);
    expect(result.sourceResolved).toContain('Fallback City');
    expect(result.destinationResolved).toContain('Fallback City');
  });
});

describe('geocodeQuery default coordinates', () => {
  it('returns default coordinates after all lookups fail', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
    globalThis.fetch = fetchMock;
    const req: RouteCompareRequest = {
      source: 'Nonexistent',
      destination: 'Imaginary',
      travelMode: 'driving',
    };
    const extendedFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('router.project-osrm.org')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              routes: [
                {
                  geometry: { type: 'LineString', coordinates: [[77.2167, 28.6315], [77.2167, 28.6315]] },
                  distance: 1000,
                  duration: 600,
                },
              ],
            }),
        });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ current: { pm2_5: 120, pm10: 180, nitrogen_dioxide: 60 } }),
        });
      }
      return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
    });
    globalThis.fetch = extendedFetch;
    const result = await fetchCommuteComparison(req);
    expect(result.sourceResolved).toMatch(/Nonexistent/i);
    expect(result.destinationResolved).toMatch(/Imaginary/i);
  });
});

describe('synthetic fallback for OSRM failure', () => {
  it('creates synthetic routes when OSRM request fails', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('router.project-osrm.org')) {
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ current: { pm2_5: 130, pm10: 190, nitrogen_dioxide: 65 } }) });
      }
      return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
    });
    globalThis.fetch = fetchMock;
    const req: RouteCompareRequest = {
      source: 'Delhi',
      destination: 'Noida',
      travelMode: 'walking',
    };
    const result = await fetchCommuteComparison(req);
    expect(result.routes.length).toBeGreaterThanOrEqual(2);
    expect(result.routes[0].geometryGeojson.type).toBe('LineString');
  });
});

describe('AQI fallback handling', () => {
  it('uses generated AQI values when air‑quality fetch fails', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('router.project-osrm.org')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              routes: [
                {
                  geometry: { type: 'LineString', coordinates: [[77.0, 28.0], [77.1, 28.1]] },
                  distance: 2000,
                  duration: 1200,
                },
              ],
            }),
        });
      }
      if (url.includes('air-quality-api.open-meteo.com')) {
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
    });
    globalThis.fetch = fetchMock;
    const req: RouteCompareRequest = {
      source: 'Delhi',
      destination: 'Noida',
      travelMode: 'driving',
    };
    const result = await fetchCommuteComparison(req);
    const wp = result.routes[0].waypoints[0];
    expect(wp.pm25).toBeGreaterThanOrEqual(160);
  });
});
