CREATE TABLE google_sign_ins (
    guest_id TEXT PRIMARY KEY NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    state TEXT NOT NULL,
    verifier TEXT NOT NULL,
    nonce TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);

CREATE TABLE google_accounts (
    google_subject TEXT PRIMARY KEY NOT NULL,
    guest_id TEXT NOT NULL UNIQUE REFERENCES guests (id) ON DELETE CASCADE,
    theme TEXT NOT NULL CHECK (theme IN ('light', 'dark', 'system'))
);

CREATE TABLE account_sessions (
    token_hash TEXT PRIMARY KEY NOT NULL,
    guest_id TEXT NOT NULL
    REFERENCES google_accounts (guest_id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
