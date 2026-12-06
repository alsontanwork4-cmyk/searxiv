CREATE TABLE session_boards (
    arxiv_id TEXT PRIMARY KEY NOT NULL REFERENCES papers (arxiv_id),
    session_date TEXT NOT NULL,
    board_number INTEGER NOT NULL CHECK (board_number > 0),
    UNIQUE (session_date, board_number)
);

-- Preserve the first approval date. Legacy decks use their cover date.
WITH first_publications AS (
    SELECT
        deck.arxiv_id,
        deck.rowid AS deck_order,
        min(approval.id) AS approval_order,
        coalesce(
            date(min(approval.acted_at)),
            json_extract(deck.content, '$.slides[0].date')
        ) AS session_date
    FROM published_decks AS published
    INNER JOIN decks AS deck
        ON
            published.arxiv_id = deck.arxiv_id
            AND published.paper_version = deck.paper_version
    LEFT JOIN review_actions AS approval
        ON
            deck.arxiv_id = approval.arxiv_id
            AND approval.action_type = 'approved'
    GROUP BY deck.arxiv_id
)

INSERT INTO session_boards (arxiv_id, session_date, board_number)
SELECT
    arxiv_id,
    session_date,
    row_number() OVER (
        PARTITION BY session_date ORDER BY approval_order, deck_order
    ) AS board_number
FROM first_publications;

-- Directly loaded published decks carry their own date.
CREATE TRIGGER session_board_on_insert
AFTER INSERT ON decks
WHEN new.state = 'published'
BEGIN
    INSERT INTO session_boards (arxiv_id, session_date, board_number)
    SELECT
        new.arxiv_id,
        json_extract(new.content, '$.slides[0].date') AS session_date,
        coalesce(max(session_boards.board_number), 0) + 1 AS board_number
    FROM session_boards
    WHERE
        session_boards.session_date
        = json_extract(new.content, '$.slides[0].date')
    ON CONFLICT (arxiv_id) DO NOTHING;
END;

-- Approval assigns the next slot in the same transaction as publication.
CREATE TRIGGER session_board_on_publication
AFTER UPDATE OF state ON decks
WHEN new.state = 'published' AND old.state <> 'published'
BEGIN
    INSERT INTO session_boards (arxiv_id, session_date, board_number)
    SELECT
        new.arxiv_id,
        date('now') AS session_date,
        coalesce(max(session_boards.board_number), 0) + 1 AS board_number
    FROM session_boards
    WHERE session_boards.session_date = date('now')
    ON CONFLICT (arxiv_id) DO NOTHING;
END;
