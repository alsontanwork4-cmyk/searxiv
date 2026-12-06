-- Preserve discussions and allow deleted accounts to leave authorless comments.
CREATE TABLE account_deletion_comments (
    id TEXT PRIMARY KEY NOT NULL,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id),
    guest_id TEXT REFERENCES guests (id),
    body TEXT NOT NULL,
    parent_id TEXT REFERENCES account_deletion_comments (id),
    slide_index INTEGER CHECK (slide_index > 0),
    created_at TEXT NOT NULL DEFAULT current_timestamp,
    deleted_at TEXT,
    CHECK (
        guest_id IS NOT NULL
        OR (deleted_at IS NOT NULL AND body = '' AND slide_index IS NULL)
    )
);

INSERT INTO
    account_deletion_comments (
        id,
        arxiv_id,
        guest_id,
        body,
        parent_id,
        slide_index,
        created_at,
        deleted_at
    )
SELECT
    id,
    arxiv_id,
    guest_id,
    body,
    parent_id,
    slide_index,
    created_at,
    deleted_at
FROM comments;

CREATE TABLE account_deletion_comment_likes (
    comment_id TEXT NOT NULL REFERENCES account_deletion_comments (id),
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    PRIMARY KEY (comment_id, guest_id)
);

INSERT INTO account_deletion_comment_likes (comment_id, guest_id)
SELECT
    comment_id,
    guest_id
FROM comment_likes;

DROP TABLE comment_likes;
DROP TABLE comments;
ALTER TABLE account_deletion_comments RENAME TO comments;
ALTER TABLE account_deletion_comment_likes RENAME TO comment_likes;

CREATE INDEX comments_by_paper ON comments (arxiv_id, created_at, id);
CREATE INDEX comments_by_parent ON comments (parent_id);
CREATE INDEX comments_by_guest ON comments (guest_id);
CREATE INDEX comment_likes_by_guest ON comment_likes (guest_id);

-- This trigger and the cascades run in the same statement as account deletion.
CREATE TRIGGER clean_up_deleted_account
BEFORE DELETE ON guests
WHEN
    EXISTS (
        SELECT 1 FROM google_accounts
        WHERE google_accounts.guest_id = old.id
    )
BEGIN
    UPDATE comments
    SET
        guest_id = NULL,
        body = '',
        slide_index = NULL,
        deleted_at = coalesce(deleted_at, current_timestamp)
    WHERE guest_id = old.id;

    DELETE FROM likes
    WHERE guest_id = old.id;
END;
