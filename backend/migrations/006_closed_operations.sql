CREATE TABLE IF NOT EXISTS closed_operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    portfolio_id INTEGER,
    symbol TEXT NOT NULL,
    category TEXT NOT NULL,
    institution TEXT,
    quantity REAL NOT NULL,
    average_price REAL NOT NULL,
    sale_price REAL NOT NULL,
    fees REAL NOT NULL DEFAULT 0,
    closed_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_closed_operations_user_date
ON closed_operations(user_id, closed_at DESC, id DESC);
