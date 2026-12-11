ALTER TABLE portfolios ADD COLUMN reference_price REAL CHECK (reference_price > 0);
UPDATE portfolios SET reference_price = avg_price, avg_price = 0 WHERE source = 'b3' AND cost_confirmed = 0 AND avg_price > 0;
