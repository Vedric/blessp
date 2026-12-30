'use strict';

const { amountCents, priceCents, setPieces } = require('./check-catalogue.cjs');

// Un coût par fiche, comme pour le prix de vente. Ne rien déduire du stock.
function inventoryMargins(groups) {
  const clean = value => typeof value === 'string' ? value.trim() : null;
  const costs = new Map(groups.map(g => [g.name, amountCents(clean(g.cost))]));

  return groups.map(group => {
    const saleCents = priceCents(clean(group.price));
    const pieces = Object.hasOwn(setPieces, group.name) ? setPieces[group.name] : null;
    const automatic = pieces && (group.cost === undefined || clean(group.cost) === '');
    const source = automatic ? 'parts' : pieces ? 'lot' : 'unit';
    let costCents = costs.get(group.name);
    if (automatic) {
      const [top, bottom] = pieces;
      const hoodie = costs.get(top);
      const pants = bottom === 'Black Pants' ? amountCents(clean(group.pantsCost)) : costs.get(bottom);
      costCents = hoodie == null || pants == null ? null : hoodie + pants;
    }
    const result = { source, saleCents, costCents, marginCents: null, marginBasisPoints: null };
    if (saleCents === null || costCents === null) return result;

    const marginCents = saleCents - costCents;
    // Un point de base vaut 0,01 %. Arrondir les demi-points de façon symétrique.
    const numerator = Math.abs(marginCents) * 10000;
    const magnitude = Math.floor((numerator + Math.floor(saleCents / 2)) / saleCents);
    result.marginCents = marginCents;
    result.marginBasisPoints = marginCents < 0 && magnitude ? -magnitude : magnitude;
    return result;
  });
}

module.exports = { inventoryMargins };
