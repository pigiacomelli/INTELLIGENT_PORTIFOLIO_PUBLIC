import { getDb } from '../db.js';

export class ClosedOperationsService {
    async list(userId: number) {
        const db = await getDb();
        return db.all(`SELECT id, portfolio_id AS portfolioId, symbol, category,
            institution, quantity, average_price AS averagePrice,
            sale_price AS salePrice, fees, closed_at AS closedAt,
            (quantity * (sale_price - average_price) - fees) AS profit,
            CASE WHEN quantity * average_price > 0 THEN
                ((quantity * (sale_price - average_price) - fees) / (quantity * average_price)) * 100
            ELSE 0 END AS returnPercent
            FROM closed_operations WHERE user_id = ? ORDER BY closed_at DESC, id DESC`, [userId]);
    }

    async close(userId: number, assetId: number, salePrice: number, fees: number, closedAt: string) {
        const db = await getDb();
        return db.transaction(async tx => {
            const asset = await tx.get(`SELECT p.id, p.portfolio_id, p.symbol, p.quantity, p.avg_price, p.cost_confirmed,
                p.instituicao, COALESCE(a.type, 'acoes') AS category
                FROM portfolios p LEFT JOIN assets a ON a.symbol = p.symbol
                WHERE p.id = ? AND p.user_id = ?`, [assetId, userId]);
            if (!asset) throw new Error('Ativo não encontrado.');
            if (!asset.cost_confirmed || !Number.isFinite(asset.quantity) || asset.quantity <= 0 || !Number.isFinite(asset.avg_price) || asset.avg_price <= 0) {
                throw new Error('Confirme um preço médio de compra válido antes de fechar a operação.');
            }
            await tx.run(`INSERT INTO closed_operations
                (user_id, portfolio_id, symbol, category, institution, quantity, average_price, sale_price, fees, closed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [userId, asset.portfolio_id, asset.symbol, asset.category, asset.instituicao,
                    asset.quantity, asset.avg_price, salePrice, fees, closedAt]);
            await tx.run('DELETE FROM portfolios WHERE id = ? AND user_id = ?', [assetId, userId]);
            return { profit: asset.quantity * (salePrice - asset.avg_price) - fees };
        });
    }
}
