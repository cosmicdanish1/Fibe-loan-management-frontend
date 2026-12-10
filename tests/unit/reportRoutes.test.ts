import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { API_ROUTES } from '../../src/services/apiVersionConfig';

// ES-953: the only reports controller is /reports (plural); nothing may call /report/...
describe('report routes point at /reports', () => {
  it('apiVersionConfig report routes all start with /reports/', () => {
    const r = API_ROUTES.reports;
    const urls = [r.heads(), r.banks(), r.wings(), r.offices(), r.offices('2'), r.loanTypes(), r.defaulters(), r.cashbookMonthly(), r.memberProfile('1'), r.diagnostic()];
    for (const u of urls) expect(u.startsWith('/reports/')).toBe(true);
  });
  it('api.ts has no call to the singular /report/ path', () => {
    const src = readFileSync('src/services/api.ts', 'utf8');
    expect(src).not.toMatch(/[`'"]\/report\//);
  });
});
