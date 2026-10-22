CREATE TABLE IF NOT EXISTS portfolio_analysis_settings (
    user_id INTEGER NOT NULL,
    portfolio_id INTEGER NOT NULL,
    targets_json TEXT NOT NULL DEFAULT 'null',
    asset_metadata_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, portfolio_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (portfolio_id) REFERENCES portfolio_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS portfolio_analysis_snapshots (
    user_id INTEGER NOT NULL,
    portfolio_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    total_value REAL NOT NULL,
    PRIMARY KEY (user_id, portfolio_id, date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (portfolio_id) REFERENCES portfolio_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS portfolio_cash_flows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    portfolio_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('aporte', 'retirada')),
    amount REAL NOT NULL CHECK (amount > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (portfolio_id) REFERENCES portfolio_groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_portfolio_cash_flows_portfolio_date
ON portfolio_cash_flows(user_id, portfolio_id, date);
