import { DatabaseSync } from 'node:sqlite'

export const db = new DatabaseSync(process.env.CODIN_DB ?? 'codin.db');

db.exec('PRAGMA journal_mode = WAL');

db.exec(`
    CREATE TABLE IF NOT EXISTS users(
        id          INTEGER PRIMARY KEY,
        name        TEXT NOT NULL UNIQUE,
        key_hash    TEXT NOT NULL UNIQUE,
        last_hash   TEXT,
        last_end    INTEGER,
        created     INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS spans (
        id          INTEGER PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id),
        start       INTEGER NOT NULL,   -- seconds
        end         INTEGER NOT NULL,
        category    TEXT NOT NULL,
        project     TEXT,
        hash        TEXT NOT NULL,
        prev        TEXT NOT NULL,
        UNIQUE (user_id, hash)
    );

    CREATE INDEX IF NOT EXISTS spans_user_start ON spans (user_id, start);
    `)

const columns = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
if (!columns.some((c) => c.name === 'hc_id')) {
    db.exec(`
        ALTER TABLE users ADD COLUMN hc_id TEXT;
        ALTER TABLE users ADD COLUMN hc_status TEXT;
        CREATE UNIQUE INDEX users_hc_id ON users (hc_id);
        `)
}

db.exec(`
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash      TEXT PRIMARY KEY,
            hc_id           TEXT NOT NULL,
            hc_status       TEXT NOT NULL,
            expires         INTEGER NOT NULL
        );
    `)

db.exec(`
    CREATE TABLE IF NOT EXISTS commits (
    id          INTEGER PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    project     TEXT NOT NULL,
    sha         TEXT NOT NULL,
    time        INTEGER NOT NULL,   -- seconds
    files       INTEGER NOT NULL,
    added       INTEGER NOT NULL,
    removed     INTEGER NOT NULL,
    UNIQUE (user_id, sha)
    );
    CREATE INDEX IF NOT EXISTS commits_user_time ON commits (user_id, time)
    `)

db.exec(`
    CREATE TABLE IF NOT EXISTS devices (
    user_id         INTEGER NOT NULL REFERENCES users(id),
    device          TEXT NOT NULL,
    last_hash       TEXT NOT NULL,
    last_end        INTEGER NOT NULL,
    PRIMARY KEY (user_id, device)
    )`)