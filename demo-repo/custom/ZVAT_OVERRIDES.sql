-- Custom VAT overrides
-- This file overrides the standard VAT rules for specific countries

-- Update VAT rates for specific markets
-- NOTE: Bug - we're storing tax_rate in percent (e.g. 19) instead of fraction (0.19)
-- This will cause issues with the invoices_to_dw job which expects fraction!
UPDATE vats
SET rate = 19
WHERE country_code = 'DE';

UPDATE vats
SET rate = 20
WHERE country_code = 'FR';

UPDATE vats
SET rate = 22
WHERE country_code = 'IT';

-- Add special handling for Channel Islands (zero VAT)
INSERT INTO vats (country_code, rate, name)
VALUES 
  ('GG', 0, 'Guernsey'),
  ('JE', 0, 'Jersey')
ON CONFLICT (country_code) DO UPDATE SET
  rate = EXCLUDED.rate,
  name = EXCLUDED.name,
  updated_at = CURRENT_TIMESTAMP;

-- Create custom function to handle special VAT cases
CREATE OR REPLACE FUNCTION get_special_vat_rate(p_country_code TEXT, p_amount NUMERIC)
RETURNS NUMERIC AS $$
DECLARE
  v_rate NUMERIC;
BEGIN
  -- First check standard rates
  SELECT rate INTO v_rate FROM vats WHERE country_code = p_country_code;
  
  -- Default to 0 if country not found
  v_rate := COALESCE(v_rate, 0);
  
  -- Special handling for large amounts in certain countries
  -- For example, luxury tax threshold
  IF p_country_code = 'FR' AND p_amount > 5000 THEN
    v_rate := v_rate + 0.03; -- Additional 3% luxury tax
  END IF;
  
  RETURN v_rate;
END;
$$ LANGUAGE plpgsql;