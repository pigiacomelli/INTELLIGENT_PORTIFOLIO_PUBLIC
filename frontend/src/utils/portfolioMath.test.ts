import { describe, expect, it } from 'vitest';
import { assetValue } from './portfolioMath';

describe('assetValue', () => {
    it('uses financial value, never the asset quantity as a monetary fallback', () => {
        expect(assetValue({ 'Valor Atualizado': 0 })).toBe(0);
        expect(assetValue({ 'Valor Atualizado': undefined })).toBe(0);
        expect(assetValue({ 'Valor Atualizado': 25.5 })).toBe(25.5);
        expect(assetValue({ 'Valor Atualizado': Number.NaN })).toBe(0);
    });
});
