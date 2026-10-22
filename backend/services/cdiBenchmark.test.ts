import { describe, expect, it } from 'vitest';
import { compoundCdi } from './cdiBenchmark.js';

describe('CDI benchmark', () => {
    it('compounds daily rates only after the first portfolio snapshot', () => {
        const result = compoundCdi([
            { data: '01/10/2026', valor: '0.1' },
            { data: '02/10/2026', valor: '0.2' },
            { data: '03/10/2026', valor: '0.3' }
        ], '2026-10-01', '2026-10-03');
        expect(result?.returnPercent).toBeCloseTo(((1.002 * 1.003) - 1) * 100);
        expect(result?.throughDate).toBe('2026-10-03');
    });
});
