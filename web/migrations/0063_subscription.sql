-- A subscription has no daily dollar cap or per-request dollar charge.
ALTER TABLE pipeline_charges
ADD COLUMN cap_micros INTEGER CHECK (cap_micros > 0);

UPDATE pipeline_charges SET cap_micros = daily_limit_usd_micros;
ALTER TABLE pipeline_charges DROP COLUMN daily_limit_usd_micros;
ALTER TABLE pipeline_charges RENAME COLUMN cap_micros TO daily_limit_usd_micros;

ALTER TABLE pipeline_charges ADD COLUMN model TEXT;
ALTER TABLE pipeline_charges ADD COLUMN effort TEXT;
ALTER TABLE pipeline_charges ADD COLUMN input_tokens INTEGER;
ALTER TABLE pipeline_charges ADD COLUMN output_tokens INTEGER;
