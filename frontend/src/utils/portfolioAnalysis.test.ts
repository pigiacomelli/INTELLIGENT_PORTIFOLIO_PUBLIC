import { simulateContribution } from './contribution';
import { exposureRows } from './portfolioAnalysis';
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

it('distribui o ETF uma única vez e mede dólar separadamente', () => {
    const metrics = analyzePortfolio({ ativos: { etfs: [{ ticker: 'TEST11', Quantidade: 1, 'Valor Atualizado': 1000 }] }, totais: { etfs: 1000 } },
        { 'etfs|TEST11': { cryptoPercent: 70, foreignPercent: 20, usdPercent: 40 } });
    expect(metrics.macroValues).toMatchObject({ cripto: 700, exterior: 200, acoes_br: 100 });
    expect(metrics.usdValue).toBe(400);
    expect(metrics.total).toBe(1000);
});

it('mantém o ETF na classe original até o usuário definir sua exposição', () => {
    const portfolio = { ativos: { etfs: [{ ticker: 'BIT11', Quantidade: 1, 'Valor Atualizado': 100 }] }, totais: { etfs: 100 } };
    const manual = analyzePortfolio(portfolio, { 'etfs|BIT11': { underlying: 'Bitcoin', currency: 'USD' } });
    expect(manual.macroValues).toMatchObject({ acoes_br: 100, cripto: 0 });
    expect(manual.usdCovered).toBe(0);
    const zero = analyzePortfolio(portfolio, { 'etfs|BIT11': { usdPercent: 0 } });
    expect(zero.usdCovered).toBe(100);
    expect(zero.usdValue).toBe(0);
});

it('conta exposições que se sobrepõem sem duplicar o patrimônio econômico', () => {
    const portfolio = { ativos: {
        etfs: [{ ticker: 'ETF', Quantidade: 1, 'Valor Atualizado': 600 }],
        cripto: [{ ticker: 'BTC', Quantidade: 1, 'Valor Atualizado': 300 }],
        acoes_internacionais: [{ ticker: 'INT', Quantidade: 1, 'Valor Atualizado': 100 }]
    }, totais: {} };
    const metrics = analyzePortfolio(portfolio, {
        'etfs|ETF': { foreignPercent: 100, cryptoPercent: 100, usdPercent: 0 },
        'cripto|BTC': { foreignPercent: 50 },
        'acoes_internacionais|INT': { foreignPercent: 0 }
    });
    expect(metrics.directForeign + metrics.indirectForeign).toBe(750);
    expect(metrics.macroValues.cripto).toBe(900);
    expect(metrics.macroValues.exterior).toBe(0);
    expect(metrics.macroValues.alternativos).toBe(100);
    expect(metrics.usdCovered).toBe(600);
    expect(Object.values(metrics.macroValues).reduce((a,b) => a+b)).toBe(metrics.total);
});

it('reconcilia o valor exposto por ticker entre instituições e omite exposições nulas', () => {
    const metrics = analyzePortfolio({ ativos: { etfs: [
        { ticker: 'A11', Quantidade: 1, 'Valor Atualizado': 600 },
        { ticker: 'A11', Quantidade: 1, 'Valor Atualizado': 400 },
        { ticker: 'B11', Quantidade: 1, 'Valor Atualizado': 500 }
    ] }, totais: {} }, {
        'etfs|A11': { usdPercent: 9, cryptoPercent: 50, foreignPercent: 100 },
        'etfs|B11': { usdPercent: 0 }
    });
    expect(metrics.exposureHoldings.usd).toEqual([{ name: 'A11', value: 90 }]);
    expect(metrics.exposureHoldings.international).toEqual([{ name: 'A11', value: 1000 }]);
    expect(metrics.exposureHoldings.crypto).toEqual([{ name: 'A11', value: 500 }]);
    expect(metrics.usdCovered).toBe(1500);
});

it('classifica bonds e ETFs internacionais por categoria mesmo com ajustes legados', () => {
    const metrics = analyzePortfolio({ ativos: {
        bonds: [{ ticker: 'BOND', Quantidade: 1, 'Valor Atualizado': 600 }],
        etfs_internacional: [{ ticker: 'ETF', Quantidade: 1, 'Valor Atualizado': 400 }],
        etfs: [{ ticker: 'BR11', Quantidade: 1, 'Valor Atualizado': 100 }]
    }, totais: {} }, {
        'bonds|BOND': { foreignPercent: 0, cryptoPercent: 80 },
        'etfs_internacional|ETF': { usdPercent: 0, foreignPercent: 15 }
    });
    expect(metrics.macroValues).toMatchObject({ renda_fixa: 600, exterior: 400, acoes_br: 100, cripto: 0 });
    expect(metrics.internationalFixedIncome).toBe(600);
    expect(metrics.directForeign).toBe(1000);
    expect(metrics.total).toBe(1100);
    expect(metrics.usdCovered).toBe(400);
    expect(metrics.exposureHoldings.usd).toEqual([{ name: 'ETF', value: 400 }]);
    expect(metrics.exposureHoldings.international).toEqual([{ name: 'BOND', value: 600 }, { name: 'ETF', value: 400 }]);
});

describe('simulação de aporte', () => {
    const portfolio = { ativos: {
        renda_fixa: [
            { ticker: 'CDB A', Quantidade: 1, 'Valor Atualizado': 100000 },
            { ticker: 'LCI B', Quantidade: 1, 'Valor Atualizado': 102000 },
            { ticker: 'CDB C', Quantidade: 1, 'Valor Atualizado': 5000 }
        ],
        etfs_internacional: [{ ticker: 'ETF', Quantidade: 1, 'Valor Atualizado': 1000 }]
    }, totais: {} };
    const metadata = {
        'renda_fixa|CDB A': { fgcEligible: true, fgcGroup: 'Grupo Alfa' },
        'renda_fixa|LCI B': { fgcEligible: true, fgcGroup: ' GRUPO   ALFA ' },
        'etfs_internacional|ETF': { incomeType: 'variable' as const, cryptoPercent: 20 }
    };
    it('soma parcelas em centavos, mantém a carteira real e soma o grupo entre emissores', () => {
        const { projected, amount } = simulateContribution(portfolio, metadata, [
            { key: 'renda_fixa|CDB A', amount: '48.000,01' }, { key: 'etfs_internacional|ETF', amount: '1000.20' }
        ]);
        expect(amount).toBe(49000.21);
        expect(projected!.total).toBeCloseTo(208000 + 49000.21, 2);
        expect(projected!.fgcGroups.get('GRUPO ALFA')).toBe(250000.01);
        expect(projected!.fgcUnknown).toBe(5000);
        const rows = exposureRows(projected!);
        expect(rows.map(r => Math.round(r.value! * 100))).toEqual([200020, 25500001, 200020, 40004, 160016]);
        expect(portfolio.ativos.renda_fixa).toHaveLength(3);
    });
    it('ignora linhas vazias e bloqueia parcelas inválidas e ativos ausentes', () => {
        expect(simulateContribution(portfolio, metadata, [{ key: '', amount: '' }])).toEqual({});
        for (const amount of ['0', '-25', '1,234', 'abc', '999999999999999999999']) {
            expect(simulateContribution(portfolio, metadata, [{ key: 'renda_fixa|CDB A', amount }]).error).toBeTruthy();
        }
        expect(simulateContribution(portfolio, metadata, [{ key: '', amount: '100' }]).error).toBeTruthy();
    });
});
