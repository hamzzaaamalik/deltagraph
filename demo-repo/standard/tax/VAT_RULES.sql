-- Standard VAT rules

-- Create table for VAT rates
CREATE TABLE IF NOT EXISTS vats (
  country_code TEXT PRIMARY KEY,
  rate NUMERIC(5,4) NOT NULL CHECK (rate >= 0 AND rate <= 1),
  name TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert standard EU VAT rates
INSERT INTO vats (country_code, rate, name) VALUES
('DE', 0.19, 'Germany'),
('FR', 0.2, 'France'),
('IT', 0.22, 'Italy'),
('ES', 0.21, 'Spain'),
('NL', 0.21, 'Netherlands'),
('BE', 0.21, 'Belgium'),
('LU', 0.16, 'Luxembourg'),
('GB', 0.2, 'United Kingdom'),
('SE', 0.25, 'Sweden'),
('DK', 0.25, 'Denmark'),
('FI', 0.24, 'Finland'),
('PT', 0.23, 'Portugal'),
('IE', 0.23, 'Ireland'),
('AT', 0.2, 'Austria'),
('GR', 0.24, 'Greece')
ON CONFLICT (country_code) DO UPDATE SET
  rate = EXCLUDED.rate,
  name = EXCLUDED.name,
  updated_at = CURRENT_TIMESTAMP;

-- Function to get VAT rate for a country
CREATE OR REPLACE FUNCTION get_vat_rate(p_country_code TEXT)
RETURNS NUMERIC AS $$
DECLARE
  v_rate NUMERIC;
BEGIN
  SELECT rate INTO v_rate FROM vats WHERE country_code = p_country_code;
  
  -- Default to 0 if country not found
  RETURN COALESCE(v_rate, 0);
END;
$$ LANGUAGE plpgsql;

-- Function to calculate VAT amount
CREATE OR REPLACE FUNCTION calculate_vat(p_amount NUMERIC, p_country_code TEXT)
RETURNS NUMERIC AS $$
DECLARE
  v_rate NUMERIC;
BEGIN
  SELECT rate INTO v_rate FROM vats WHERE country_code = p_country_code;
  
  -- Default to 0 if country not found
  v_rate := COALESCE(v_rate, 0);
  
  RETURN ROUND(p_amount * v_rate, 2);
END;
$$ LANGUAGE plpgsql;