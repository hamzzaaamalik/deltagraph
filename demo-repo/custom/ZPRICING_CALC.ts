/**
 * Custom pricing implementation for EU B2C customers
 */

import { price as standardPrice, PricingParams } from './standard/pricing/PRICING_CORE';

/**
 * Calculate the price with custom rules
 * @param params Pricing parameters
 * @returns The calculated price
 */
export function price(params: PricingParams): number {
  const { countryCode, customerType } = params;
  
  // Special pricing for EU B2C customers
  if (isEuropeanCountry(countryCode) && customerType === 'B2C') {
    return calculateCustomEuB2cPrice(params);
  }
  
  // Otherwise use standard pricing
  return standardPrice(params);
}

/**
 * Calculate custom pricing for EU B2C customers
 */
function calculateCustomEuB2cPrice(params: PricingParams): number {
  const { netAmount, quantity, discountPercent = 0 } = params;
  
  // Apply base calculation
  let calculatedPrice = netAmount * quantity;
  
  // Apply special B2C discount for EU
  const customDiscount = (discountPercent / 100) + 0.03; // additional 3% for B2C
  calculatedPrice = calculatedPrice * (1 - customDiscount);
  
  // Add fixed promo fee
  calculatedPrice += 5.99;
  
  return roundToTwoDecimals(calculatedPrice);
}

/**
 * Check if a country code is European
 */
function isEuropeanCountry(countryCode: string): boolean {
  const euCountryCodes = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'PT', 'GR', 'IE', 'AT', 'FI', 'SE', 'DK'];
  return euCountryCodes.includes(countryCode);
}

/**
 * Round to two decimal places
 */
function roundToTwoDecimals(amount: number): number {
  return Math.round(amount * 100) / 100;
}