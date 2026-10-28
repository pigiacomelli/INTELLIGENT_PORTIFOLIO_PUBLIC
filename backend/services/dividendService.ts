import { getDb } from '../db.js';

export class DividendService {
    async list(userId: number) {
        const db = await getDb();
        return db.all(`SELECT id, symbol, amount, received_at AS receivedAt
            FROM dividends WHERE user_id = ? ORDER BY received_at DESC, id DESC`, [userId]);
    }

    async create(userId: number, symbol: string, amount: number, receivedAt: string) {
        const db = await getDb();
        const result = await db.run(
            'INSERT INTO dividends (user_id, symbol, amount, received_at) VALUES (?, ?, ?, ?)',
            [userId, symbol, amount, receivedAt]
        );
        return db.get('SELECT id, symbol, amount, received_at AS receivedAt FROM dividends WHERE id = ? AND user_id = ?', [result.lastInsertRowid, userId]);
    }

    async remove(userId: number, id: number) {
        const db = await getDb();
        const result = await db.run('DELETE FROM dividends WHERE id = ? AND user_id = ?', [id, userId]);
        return result.changes > 0;
    }
}
