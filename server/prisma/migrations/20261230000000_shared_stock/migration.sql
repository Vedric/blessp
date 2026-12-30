-- Les ensembles existants restent indépendants. Une composition ne porte aucun stock propre.
ALTER TABLE product_variants
  ADD COLUMN hoodie_id TEXT REFERENCES product_variants(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD COLUMN pants_id TEXT REFERENCES product_variants(id) ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD CONSTRAINT set_components CHECK (
    (hoodie_id IS NULL AND pants_id IS NULL) OR
    (hoodie_id IS NOT NULL AND pants_id IS NOT NULL AND hoodie_id <> pants_id
     AND id <> hoodie_id AND id <> pants_id AND stock = 0)
  );
CREATE INDEX product_variants_hoodie_id_idx ON product_variants(hoodie_id);
CREATE INDEX product_variants_pants_id_idx ON product_variants(pants_id);

-- L'annulation reconstitue exactement la réservation, même après modification du catalogue.
ALTER TABLE order_items
  ADD COLUMN reserved_variant_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN reserved_part_labels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX order_items_reserved_variant_ids_idx ON order_items USING GIN (reserved_variant_ids);

-- Une pièce interne peut être inactive à la vente seule. Une pièce supprimée ou
-- une option retirée du catalogue bloque en revanche l'ensemble.
CREATE VIEW variant_availability AS
SELECT v.id, v.product_id, v.size, v.color, v.sku, v.hoodie_id, v.pants_id,
       v.stock AS physical_stock,
       CASE WHEN v.hoodie_id IS NULL THEN ARRAY[]::TEXT[]
         ELSE ARRAY[concat_ws(' · ', a.name, h.sku), concat_ws(' · ', b.name, p.sku)]
       END AS part_labels,
       CASE
         WHEN v.hoodie_id IS NULL THEN v.stock
         WHEN s.category = 'sets'
           AND h.hoodie_id IS NULL AND p.hoodie_id IS NULL
           AND h.size = v.size AND p.size = v.size AND h.color = v.color AND p.color = v.color
           AND a.category = 'hoodies' AND b.category = 'pants'
           AND a.deleted_at IS NULL AND b.deleted_at IS NULL
           AND v.size = ANY(a.sizes) AND v.size = ANY(b.sizes) AND v.size = ANY(s.sizes)
           AND v.color = ANY(a.colors) AND v.color = ANY(b.colors) AND v.color = ANY(s.colors)
           THEN LEAST(h.stock, p.stock)
         ELSE 0
       END AS stock
FROM product_variants v
JOIN products s ON s.id = v.product_id
LEFT JOIN product_variants h ON h.id = v.hoodie_id
LEFT JOIN products a ON a.id = h.product_id
LEFT JOIN product_variants p ON p.id = v.pants_id
LEFT JOIN products b ON b.id = p.product_id;

ALTER TABLE stock_adjustments DROP CONSTRAINT stock_adjustments_reason,
  ADD CONSTRAINT stock_adjustments_reason CHECK (reason IN (
    'initial', 'editor', 'restock', 'count', 'damage', 'return', 'correction', 'composition'
  ));
