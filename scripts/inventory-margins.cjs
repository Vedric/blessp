'use strict';

const { amountCents, priceCents, setPieces } = require('./check-catalogue.cjs');

// Un coût par fiche, comme pour le prix de vente. Ne rien déduire du stock.
function inventoryMargins(groups) {
  const clean = value => typeof value === 'string' ? value.trim() : null;
  const cents = value => amountCents(clean(value));
  // Arrondir les demi-centimes et les demi-points de base symétriquement.
  function roundedRatio(numerator, denominator) {
    const magnitude = Math.floor((Math.abs(numerator) + Math.floor(denominator / 2)) / denominator);
    return numerator < 0 && magnitude ? -magnitude : magnitude;
  }
  const costs = new Map(groups.map(g => [g.name, cents(g.cost)]));

  return groups.map(group => {
    const saleCents = priceCents(clean(group.price));
    const pieces = Object.hasOwn(setPieces, group.name) ? setPieces[group.name] : null;
    const automatic = pieces && (group.cost === undefined || clean(group.cost) === '');
    const source = automatic ? 'parts' : pieces ? 'lot' : 'unit';
    let costCents = costs.get(group.name);
    if (automatic) {
      const [top, bottom] = pieces;
      const hoodie = costs.get(top);
      const pants = bottom === 'Black Pants' ? cents(group.pantsCost) : costs.get(bottom);
      costCents = hoodie == null || pants == null ? null : hoodie + pants;
    }
    // Un lot est une vente. Les frais des fiches de ses pièces ne sont pas cumulés.
    const fixed = cents(group.paymentFee);
    const rate = group.paymentRate === undefined || clean(group.paymentRate) === '' ? 0 : cents(group.paymentRate);
    const packaging = cents(group.packagingFee);
    const shipping = cents(group.shippingFee);
    const paymentCents = fixed === null || rate === null || rate > 10000 || saleCents === null
      ? null : fixed + roundedRatio(saleCents * rate, 10000);
    const feesCents = paymentCents === null || packaging === null || shipping === null
      ? null : paymentCents + packaging + shipping;
    const result = {
      source, saleCents, costCents, marginCents: null, marginBasisPoints: null,
      paymentCents, feesCents, netCents: null, netBasisPoints: null,
    };
    if (saleCents === null || costCents === null) return result;

    result.marginCents = saleCents - costCents;
    result.marginBasisPoints = roundedRatio(result.marginCents * 10000, saleCents);
    if (feesCents !== null) {
      result.netCents = result.marginCents - feesCents;
      result.netBasisPoints = roundedRatio(result.netCents * 10000, saleCents);
    }
    return result;
  });
}

module.exports = { inventoryMargins };
