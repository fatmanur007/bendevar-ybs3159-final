-- 0024 · Keşfet demo kataloğu (2026-12-23)
-- Demo ilan ile kaynak dosyadaki demoId eşlemesi (kopya önler), vitrin sırası ve arama kelimeleri.
CREATE TABLE demo_catalog_items (
  listing_id    INTEGER PRIMARY KEY REFERENCES listings (id) ON DELETE CASCADE,
  demo_id       TEXT    NOT NULL UNIQUE CHECK (length(demo_id) BETWEEN 3 AND 80),
  display_order INTEGER NOT NULL UNIQUE CHECK (display_order >= 1),
  search_terms  TEXT    NOT NULL DEFAULT '' CHECK (length(search_terms) <= 200),
  created_at    TEXT    NOT NULL
) STRICT;

-- Keşfet, harita ve benzer ilanlarda gösterilmeyen ilanlar. İlanın durumu, kiralamaları ve kayıtları değişmez.
CREATE TABLE listing_explore_hidden (
  listing_id INTEGER PRIMARY KEY REFERENCES listings (id) ON DELETE CASCADE,
  reason     TEXT    NOT NULL CHECK (length(reason) BETWEEN 3 AND 80),
  created_at TEXT    NOT NULL
) STRICT;
