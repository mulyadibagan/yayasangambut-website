ALTER TABLE inventory_assets ADD COLUMN new_ownership TEXT NOT NULL DEFAULT 'yg' CHECK(new_ownership IN ('yg','personal','institution'));
UPDATE inventory_assets SET new_ownership=ownership;
ALTER TABLE inventory_assets DROP COLUMN ownership;
ALTER TABLE inventory_assets RENAME COLUMN new_ownership TO ownership;

-- Correct only the previously recorded loan while its original description still matches.
UPDATE inventory_assets SET ownership='institution', version=version+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id=71 AND ownership='personal' AND archived=0 AND owner_name NOT IN ('','Yayasan Gambut')
 AND name LIKE '%(pinjaman %)' AND notes LIKE 'Milik organisasi %, dipinjamkan kepada Yayasan Gambut.%';
