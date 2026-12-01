export const shippingConfig = Object.freeze({
  standardCents: 8000,
  expressCents: 18000,
  freeStandardThresholdCents: 500000,
});

export function calculateShippingCents({ shippingMethod = 'STANDARD', merchandiseCents }) {
  if (!Number.isInteger(merchandiseCents) || merchandiseCents < 0) {
    const error = new Error('Merchandise total must be a non-negative integer');
    error.statusCode = 400;
    throw error;
  }

  if (shippingMethod === 'EXPRESS') return shippingConfig.expressCents;
  if (shippingMethod !== 'STANDARD') {
    const error = new Error('Unsupported shipping method');
    error.statusCode = 400;
    throw error;
  }

  return merchandiseCents >= shippingConfig.freeStandardThresholdCents ? 0 : shippingConfig.standardCents;
}

export function getShippingOptions(merchandiseCents) {
  return {
    STANDARD: calculateShippingCents({ shippingMethod: 'STANDARD', merchandiseCents }),
    EXPRESS: calculateShippingCents({ shippingMethod: 'EXPRESS', merchandiseCents }),
  };
}
