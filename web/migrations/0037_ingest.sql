ALTER TABLE decks RENAME TO previous_decks;

CREATE TABLE decks (
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id),
    paper_version INTEGER NOT NULL CHECK (paper_version > 0),
    content TEXT NOT NULL CHECK (json_valid(content)),
    state TEXT NOT NULL DEFAULT 'in_review' CHECK (
        state IN (
            'draft', 'in_review', 'published',
            'rejected', 'needs_regeneration', 'unpublished'
        )
    ),
    evidence TEXT NOT NULL CHECK (json_valid(evidence)),
    cost_usd_micros INTEGER NOT NULL CHECK (cost_usd_micros >= 0),
    submitted_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (arxiv_id, paper_version)
);

INSERT INTO
    decks (
        arxiv_id, paper_version, content, state, evidence, cost_usd_micros
    )
SELECT
    arxiv_id,
    json_extract(content, '$.paperVersion') AS paper_version,
    content,
    'published' AS state,
    '[]' AS evidence,
    0 AS cost_usd_micros
FROM previous_decks;

DROP TABLE previous_decks;

CREATE VIEW published_decks AS
SELECT
    candidate.arxiv_id,
    candidate.paper_version,
    candidate.content
FROM decks AS candidate
WHERE
    candidate.state = 'published'
    AND NOT EXISTS (
        SELECT 1
        FROM decks AS newer
        WHERE
            newer.arxiv_id = candidate.arxiv_id
            AND newer.paper_version > candidate.paper_version
            AND newer.state = 'published'
    );

CREATE TABLE pipeline_runs (
    run_id TEXT PRIMARY KEY NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'failed', 'stopped')),
    message TEXT,
    reported_at TEXT NOT NULL DEFAULT current_timestamp
);
