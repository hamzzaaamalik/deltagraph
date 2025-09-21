/**
 * Core pricing module for calculating prices based on various factors
 */

export interface PricingParams {
  netAmount: number;
  countryCode: string;
  customerType: 'B2B' | 'B2C';
  quantity: number;
  discountPercent?: number;
}

/**
 * Calculate the price for an order
 * @param params Pricing parameters
 * @returns The calculated price
 */
export function price(params: PricingParams): number {
  const { netAmount, countryCode, customerType, quantity, discountPercent = 0 } = params;
  
  // Apply base calculation
  let calculatedPrice = netAmount * quantity;
  
  // Apply discount if any
  if (discountPercent > 0) {
    calculatedPrice = calculatedPrice * (1 - (discountPercent / 100));
  }
  
  // Apply regional pricing strategy
  if (isEuropeanCountry(countryCode)) {
    calculatedPrice = applyEuropeanPricing(calculatedPrice, customerType);
  } else if (isAsianCountry(countryCode)) {
    calculatedPrice = applyAsianPricing(calculatedPrice, customerType);
  } else if (isAmericanCountry(countryCode)) {
    calculatedPrice = applyAmericanPricing(calculatedPrice, customerType);
  }
  
  return roundToTwoDecimals(calculatedPrice);
}

/**
 * Apply European pricing rules
 */
function applyEuropeanPricing(amount: number, customerType: 'B2B' | 'B2C'): number {
  if (customerType === 'B2B') {
    // B2B gets standard pricing
    return amount;
  } else {
    // B2C gets a slight markup in Europe
    return amount * 1.05;
  }
}

/**
 * Apply Asian pricing rules
 */
function applyAsianPricing(amount: number, customerType: 'B2B' | 'B2C'): number {
  if (customerType === 'B2B') {
    // B2B gets volume discount in Asia
    return amount * 0.97;
  } else {
    // B2C gets standard pricing
    return amount;
  }
}

/**
 * Apply American pricing rules
 */
function applyAmericanPricing(amount: number, customerType: 'B2B' | 'B2C'): number {
  if (customerType === 'B2B') {
    // B2B gets slight discount in Americas
    return amount * 0.98;
  } else {
    // B2C gets standard pricing
    return amount;
  }
}

/**
 * Check if a country code is European
 */
function isEuropeanCountry(countryCode: string): boolean {
  const euCountryCodes = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'PT', 'GR', 'IE', 'AT', 'FI', 'SE', 'DK'];
  return euCountryCodes.includes(countryCode);
}

/**
 * Check if a country code is Asian
 */
function isAsianCountry(countryCode: string): boolean {
  const asianCountryCodes = ['JP', 'CN', 'IN', 'SG', 'TH', 'MY', 'ID', 'PH', 'VN', 'KR'];
  return asianCountryCodes.includes(countryCode);
}

/**
 * Check if a country code is American
 */
function isAmericanCountry(countryCode: string): boolean {
  const americanCountryCodes = ['US', 'CA', 'MX', 'BR', 'AR', 'CO', 'CL', 'PE'];
  return americanCountryCodes.includes(countryCode);
}

/**
 * Round to two decimal places
 */
function roundToTwoDecimals(amount: number): number {
  return Math.round(amount * 100) / 100;
}