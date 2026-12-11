UPDATE portfolios SET avg_price = reference_price WHERE source = 'b3' AND cost_confirmed = 0 AND reference_price IS NOT NULL;
ALTER TABLE portfolios DROP COLUMN reference_price;
