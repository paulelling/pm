import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "project_management.db"


def get_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def get_write_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH, isolation_level="IMMEDIATE")
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def init_db() -> None:
    with get_write_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                email TEXT UNIQUE,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS boards (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                title TEXT NOT NULL DEFAULT 'New Board',
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS board_columns (
                id TEXT PRIMARY KEY,
                board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                position INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
                column_id TEXT NOT NULL REFERENCES board_columns(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                position INTEGER NOT NULL,
                due_date TEXT,
                priority TEXT CHECK(priority IN ('low', 'medium', 'high')),
                labels TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            """
        )
        _run_migrations(connection)


def _run_migrations(connection: sqlite3.Connection) -> None:
    migrations = [
        "ALTER TABLE users ADD COLUMN email TEXT",
        "ALTER TABLE boards ADD COLUMN description TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE cards ADD COLUMN due_date TEXT",
        "ALTER TABLE cards ADD COLUMN priority TEXT",
        "ALTER TABLE cards ADD COLUMN labels TEXT NOT NULL DEFAULT '[]'",
    ]
    for stmt in migrations:
        try:
            connection.execute(stmt)
        except Exception:
            pass
