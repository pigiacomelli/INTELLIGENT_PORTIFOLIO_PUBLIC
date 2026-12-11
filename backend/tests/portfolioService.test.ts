import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMocks = vi.hoisted(() => ({
    all: vi.fn(),
    transaction: vi.fn(),
    run: vi.fn()
}));

vi.mock('../db.js', () => ({
    getDb: vi.fn(async () => ({ all: dbMocks.all, transaction: dbMocks.transaction }))
}));

import { PortfolioService } from '../services/portfolioService.js';

describe('PortfolioService current value calculation', () => {
    beforeEach(() => {
        dbMocks.all.mockReset();
        dbMocks.transaction.mockReset();
        dbMocks.run.mockReset();
        dbMocks.all.mockResolvedValue([{
            id: 10,
            symbol: 'TEST11.SA',
            quantity: 12,
            avg_price: 8.5, reference_price: 9,
            cost_confirmed: 1,
            type: 'etfs',
            source: 'b3'
        }]);
    });

    it('keeps quantity separate and calculates value with the current market price', async () => {
        const service = new PortfolioService();
        const dashboard = await service.getDashboardFormat(1, { 'TEST11.SA': 9.5 }, 1);
        const asset = dashboard.ativos.etfs[0];

        expect(asset.Quantidade).toBe(12);
        expect(asset.precoUnitario).toBe(8.5);
        expect(asset.precoAtual).toBe(9.5);
        expect(asset['Valor Atualizado']).toBe(12 * 9.5);
    });

    it('uses the saved unit price as fallback instead of treating quantity as value', async () => {
        const service = new PortfolioService();
        const dashboard = await service.getDashboardFormat(1, {}, 1);
        const asset = dashboard.ativos.etfs[0];

        expect(asset.Quantidade).toBe(12);
        expect(asset.precoAtual).toBe(9);
        expect(asset['Valor Atualizado']).toBeCloseTo(12 * 9, 2);
    });

    it('keeps zero-valued positions at zero and reconciles invested, cash and net worth', async () => {
        const service = new PortfolioService();
        const dashboard = await service.getDashboardFormat(1, { 'SEMVALOR.SA': 0 }, 1, [
            { id: 1, symbol: 'TEST11.SA', quantity: 2, avg_price: 8, reference_price: 10, type: 'etfs', sector: 'Índices' },
            { id: 2, symbol: 'CAIXA', quantity: 15, avg_price: 1, type: 'caixa' },
            { id: 3, symbol: 'SEMVALOR.SA', quantity: 50, avg_price: 0, type: 'acoes' }
        ]);

        expect(dbMocks.all).not.toHaveBeenCalled();
        expect(dashboard.ativos.acoes[0]['Valor Atualizado']).toBe(0);
        expect(dashboard.ativos.acoes[0].precoAtual).toBe(0);
        expect(dashboard.totalInvestido).toBe(20);
        expect(dashboard.totais.caixa).toBe(15);
        expect(dashboard.patrimonioAtual).toBe(35);
        expect(Object.values(dashboard.totais).reduce((sum, value) => sum + value, 0)).toBe(dashboard.patrimonioAtual);
        expect(dashboard.allocations.tipo).toEqual(dashboard.totais);
    });

    it('saves large B3 imports in transaction-safe batches and refreshes asset category', async () => {
        const service = new PortfolioService();
        dbMocks.transaction.mockImplementation(async callback => callback({ run: dbMocks.run, all: vi.fn().mockResolvedValue([]) }));
        const positions = Array.from({ length: 120 }, (_, index) => ({
            ticker: `TEST${index}`,
            category: 'etfs',
            Quantidade: 2,
            precoUnitario: 10
        }));

        const result = await service.bulkAddAssets(1, positions, 1);
        const calls = dbMocks.run.mock.calls;
        const assetInserts = calls.filter(([sql]) => sql.includes('INSERT INTO assets'));
        const positionInserts = calls.filter(([sql]) => sql.includes('INSERT INTO portfolios'));

        expect(result).toEqual({ successful: 120, failed: 0 });
        expect(dbMocks.transaction).toHaveBeenCalledTimes(1);
        expect(assetInserts).toHaveLength(2);
        expect(positionInserts).toHaveLength(2);
        expect(positionInserts.map(([, params]) => params.length)).toEqual([990, 330]);
        expect(assetInserts[0][0]).toContain('DO UPDATE SET type = EXCLUDED.type');
    });
});
