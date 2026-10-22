import { describe, expect, it } from 'vitest';
import { analyzePortfolio, estimatedReturn, type AnalysisData } from './portfolioAnalysis';
import type { Portfolio } from './dashboardUtils';

describe('portfolio analysis', () => {
    it('separates direct exposure from unclassified ETF look-through and counts fees only where known', () => {
        const portfolio: Portfolio = {
            ativos: {
                etfs: [{ ticker: 'ETFBR11', Quantidade: 1, 'Valor Atualizado': 60 }],
                acoes_internacionais: [{ ticker: 'ABC', Quantidade: 1, 'Valor Atualizado': 30 }],
                caixa: [{ ticker: 'CAIXA', Quantidade: 10, 'Valor Atualizado': 10 }]
            },
            totais: { etfs: 60, acoes_internacionais: 30, caixa: 10 }
        };
        const unknown = analyzePortfolio(portfolio, {});
        expect(unknown.directForeign).toBe(30);
        expect(unknown.unknownLookthrough).toBe(60);
        expect(unknown.estimatedAnnualFee).toBe(0);

        const classified = analyzePortfolio(portfolio, { 'etfs|ETFBR11': { foreignPercent: 75, expenseRatio: 0.5 } });
        expect(classified.indirectForeign).toBe(45);
        expect(classified.unknownLookthrough).toBe(0);
        expect(classified.knownFeeValue).toBe(60);
        expect(classified.estimatedAnnualFee).toBeCloseTo(0.3);
        const tagged = analyzePortfolio(portfolio, { 'etfs|ETFBR11': { issuer: 'Gestora A', sector: 'Tecnologia' } });
        expect(tagged.issuers).toContainEqual({ name: 'Gestora A', value: 60 });
        expect(tagged.sectors).toContainEqual({ name: 'Tecnologia', value: 60 });
    });

    it('only estimates return after cash flows are confirmed', () => {
        const data: AnalysisData = {
            targets: null,
            assetMetadata: {},
            snapshots: [{ date: '2026-10-01', totalValue: 100 }, { date: '2026-10-11', totalValue: 120 }],
            cashFlows: [{ id: 1, date: '2026-10-06', type: 'aporte', amount: 10 }],
            flowsCompleteFrom: null
        };
        expect(estimatedReturn(data)).toBeNull();
        expect(estimatedReturn({ ...data, flowsCompleteFrom: '2026-10-01' })).toBeCloseTo(10 / 105 * 100);
    });
});
