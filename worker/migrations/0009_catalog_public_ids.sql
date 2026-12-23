-- Public identifiers are independent of internal source keys, API IDs and dates.
ALTER TABLE owner_catalog_sources ADD COLUMN public_id INTEGER CHECK(public_id IS NULL OR (typeof(public_id)='integer' AND public_id BETWEEN 1 AND 999999999));
WITH numbered AS (
 SELECT id, row_number() OVER (ORDER BY CASE WHEN id GLOB 'fb-[0-9]*' THEN 0 ELSE 1 END, CASE WHEN id GLOB 'fb-[0-9]*' THEN CAST(substr(id,4) AS INTEGER) ELSE 0 END,id) AS n FROM owner_catalog_sources
)
UPDATE owner_catalog_sources SET public_id=(SELECT n FROM numbered WHERE numbered.id=owner_catalog_sources.id) WHERE public_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS owner_catalog_sources_public_id ON owner_catalog_sources(public_id);
CREATE TRIGGER IF NOT EXISTS owner_catalog_public_id_insert AFTER INSERT ON owner_catalog_sources
WHEN NEW.public_id IS NULL
BEGIN
 UPDATE owner_catalog_sources SET public_id=(SELECT coalesce(max(public_id),0)+1 FROM owner_catalog_sources) WHERE id=NEW.id;
END;
