CREATE TABLE guest_write_limits (
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    write_kind TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (guest_id, write_kind)
);
