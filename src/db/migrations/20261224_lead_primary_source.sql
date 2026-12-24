-- One primary source per order: 'catalog' | 'cpa_partner' | 'own_stream' | 'direct'.
-- Idempotent and non-destructive: adds a nullable column, fills it for existing rows, keeps it in
-- sync with a trigger. Rule (same as src/lib/leadExport.ts → leadPrimarySource):
--   1. lead_source = 'organic_catalog'                    → catalog   (/k/<number>)
--   2. source_type = 'affiliate' OR affiliate_id NOT NULL  → cpa_partner (partner ref / /oqim/<id>)
--   3. owner_stream_id NOT NULL                            → own_stream  (?stream=own-…)
--   4. otherwise                                           → direct
ALTER TABLE leads ADD COLUMN IF NOT EXISTS primary_source text;

CREATE OR REPLACE FUNCTION leads_primary_source_of(
  p_lead_source text, p_source_type text, p_affiliate_id integer, p_owner_stream_id integer
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_lead_source = 'organic_catalog' THEN 'catalog'
    WHEN p_source_type = 'affiliate' OR p_affiliate_id IS NOT NULL THEN 'cpa_partner'
    WHEN p_owner_stream_id IS NOT NULL THEN 'own_stream'
    ELSE 'direct'
  END
$$;

CREATE OR REPLACE FUNCTION leads_primary_source_sync() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.primary_source := leads_primary_source_of(NEW.lead_source, NEW.source_type, NEW.affiliate_id, NEW.owner_stream_id);
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS leads_primary_source_trg ON leads;
CREATE TRIGGER leads_primary_source_trg
  BEFORE INSERT OR UPDATE OF lead_source, source_type, affiliate_id, owner_stream_id ON leads
  FOR EACH ROW EXECUTE FUNCTION leads_primary_source_sync();

-- Backfill / normalize existing rows (only rows whose stored value differs)
UPDATE leads
   SET primary_source = leads_primary_source_of(lead_source, source_type, affiliate_id, owner_stream_id)
 WHERE primary_source IS DISTINCT FROM leads_primary_source_of(lead_source, source_type, affiliate_id, owner_stream_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_primary_source_check') THEN
    ALTER TABLE leads ADD CONSTRAINT leads_primary_source_check
      CHECK (primary_source IS NULL OR primary_source IN ('catalog', 'cpa_partner', 'own_stream', 'direct'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS leads_primary_source_idx ON leads (primary_source);
