CREATE TABLE deck_attempts (
    request_id INTEGER PRIMARY KEY REFERENCES review_actions (id),
    content TEXT NOT NULL CHECK (json_valid(content)),
    evidence TEXT NOT NULL CHECK (json_valid(evidence)),
    cost_usd_micros INTEGER NOT NULL CHECK (cost_usd_micros >= 0),
    charge_id TEXT UNIQUE REFERENCES pipeline_charges (id),
    submitted_at TEXT NOT NULL
);

ALTER TABLE pipeline_charges
ADD COLUMN request_id INTEGER REFERENCES review_actions (id);

CREATE INDEX charges_by_request ON pipeline_charges (request_id);

CREATE VIEW pending_regenerations AS
SELECT
    actions.id AS request_id,
    actions.arxiv_id,
    actions.paper_version,
    actions.note
FROM review_actions AS actions
INNER JOIN decks
    ON
        actions.arxiv_id = decks.arxiv_id
        AND actions.paper_version = decks.paper_version
WHERE
    decks.state = 'needs_regeneration'
    AND actions.id = (
        SELECT max(newest.id) FROM review_actions AS newest
        WHERE
            newest.arxiv_id = actions.arxiv_id
            AND newest.paper_version = actions.paper_version
            AND newest.action_type = 'regeneration_requested'
    );
