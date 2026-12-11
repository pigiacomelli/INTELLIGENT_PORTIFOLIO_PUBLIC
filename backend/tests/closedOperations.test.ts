import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const directory = mkdtempSync(path.join(tmpdir(), 'portfolio-results-'));
process.env.DATABASE_PATH = path.join(directory, 'test.db');
process.env.NODE_ENV = 'test';

const { getDb } = await import('../db.js');
const { ClosedOperationsService } = await import('../services/closedOperationsService.js');
const { PortfolioService } = await import('../services/portfolioService.js');
const { DividendService } = await import('../services/dividendService.js');
const db = await getDb();
await db.exec(readFileSync(new URL('../migrations/001_init.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/006_closed_operations.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/007_confirm_average_price.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../migrations/008_dividends.sql', import.meta.url), 'utf8'));

await db.exec(readFileSync(new URL('../migrations/009_position_market_price.sql', import.meta.url), 'utf8'));

afterAll(() => rmSync(directory, { recursive: true, force: true }));
beforeAll(async () => {
    await db.run("INSERT INTO users (id, email, password_hash) VALUES (1, 'owner@example.com', 'test')");
    await db.run("INSERT INTO users (id, email, password_hash) VALUES (2, 'other@example.com', 'test')");
    await db.run("INSERT INTO portfolio_groups (id, user_id, name) VALUES (1, 1, 'Carteira')");
    await db.run("INSERT INTO assets (symbol, name, type) VALUES ('ABCD3', 'ABCD3', 'acoes')");
});

describe('closed operations', () => {
    it('saves the realised result and removes the position atomically', async () => {
        const inserted = await db.run("INSERT INTO portfolios (user_id, symbol, quantity, avg_price, portfolio_id, source) VALUES (1, 'ABCD3', 10, 20, 1, 'b3')");
        const service = new ClosedOperationsService();

        await expect(service.close(1, inserted.lastInsertRowid, 25, 3, '2026-10-28')).rejects.toThrow('Confirme um preço médio');
        await db.run('UPDATE portfolios SET cost_confirmed = 1 WHERE id = ?', [inserted.lastInsertRowid]);
        await expect(service.close(2, inserted.lastInsertRowid, 25, 3, '2026-10-28')).rejects.toThrow('Ativo não encontrado');
        expect(await db.get('SELECT id FROM portfolios WHERE id = ?', [inserted.lastInsertRowid])).not.toBeNull();

        const result = await service.close(1, inserted.lastInsertRowid, 25, 3, '2026-10-28');
        expect(result.profit).toBe(47);
        expect(await db.get('SELECT id FROM portfolios WHERE id = ?', [inserted.lastInsertRowid])).toBeNull();

        const rows = await service.list(1);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ symbol: 'ABCD3', quantity: 10, averagePrice: 20, salePrice: 25, fees: 3, profit: 47 });
        expect(rows[0].returnPercent).toBeCloseTo(23.5);
        expect(await service.list(2)).toHaveLength(0);
        await expect(service.close(1, inserted.lastInsertRowid, 25, 3, '2026-10-28')).rejects.toThrow('Ativo não encontrado');
        expect(await service.list(1)).toHaveLength(1);
    });

    it('keeps a confirmed purchase price when refreshing an imported B3 position', async () => {
        await db.run("INSERT INTO portfolios (user_id, symbol, quantity, avg_price, portfolio_id, source, instituicao, cost_confirmed) VALUES (1, 'ABCD3', 4, 19, 1, 'b3', 'Corretora X', 1)");
        const service = new PortfolioService();
        await service.bulkAddAssets(1, [{ ticker: 'ABCD3', category: 'acoes', Quantidade: 6, precoUnitario: 27, Instituição: 'Corretora X' }], 1);

        const position = await db.get("SELECT quantity, avg_price, reference_price, cost_confirmed FROM portfolios WHERE user_id = 1 AND source = 'b3'");
        expect(position).toMatchObject({ quantity: 6, avg_price: 19, reference_price: 27, cost_confirmed: 1 });
    });

    it('saves dividend receipts separately for each user and allows removal', async () => {
        const service = new DividendService();
        const dividend = await service.create(1, 'ABCD3', 12.5, '2026-10-28');
        expect(dividend).toMatchObject({ symbol: 'ABCD3', amount: 12.5, receivedAt: '2026-10-28' });
        expect(await service.list(1)).toHaveLength(1);
        expect(await service.list(2)).toHaveLength(0);
        expect(await service.remove(2, dividend.id)).toBe(false);
        expect(await service.list(1)).toHaveLength(1);
        expect(await service.remove(1, dividend.id)).toBe(true);
        expect(await service.list(1)).toHaveLength(0);
    });
});
