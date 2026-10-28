ALTER TABLE portfolios ADD COLUMN cost_confirmed INTEGER NOT NULL DEFAULT 0;
UPDATE portfolios SET cost_confirmed = 1
WHERE source = 'manual' OR symbol IN (
    SELECT symbol FROM assets WHERE type IN ('renda_fixa', 'tesouro', 'coe', 'caixa', 'imoveis')
);
