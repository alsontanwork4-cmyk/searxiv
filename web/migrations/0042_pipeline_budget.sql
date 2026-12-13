CREATE TABLE pipeline_charges (
    id TEXT PRIMARY KEY NOT NULL,
    arxiv_id TEXT NOT NULL,
    paper_version INTEGER NOT NULL,
    cost_usd_micros INTEGER NOT NULL CHECK (cost_usd_micros >= 0),
    daily_limit_usd_micros INTEGER NOT NULL CHECK (daily_limit_usd_micros > 0),
    settled INTEGER NOT NULL DEFAULT 0 CHECK (settled IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT current_timestamp
);

CREATE INDEX pipeline_charges_by_day ON pipeline_charges (created_at);
ALTER TABLE decks ADD COLUMN charge_id TEXT REFERENCES pipeline_charges (id);
ALTER TABLE papers ADD COLUMN shelf TEXT CHECK (shelf = 'classics');
ALTER TABLE paper_metadata ADD COLUMN licence TEXT;

CREATE UNIQUE INDEX decks_by_charge
ON decks (charge_id)
WHERE charge_id IS NOT NULL;
