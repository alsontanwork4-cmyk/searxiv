ALTER TABLE review_actions ADD COLUMN note TEXT;
ALTER TABLE decks ADD COLUMN returned_to_review_at TEXT;

DROP VIEW published_decks;

-- A withdrawal suppresses earlier versions of the paper.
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
            AND newer.state IN ('published', 'unpublished')
    );
