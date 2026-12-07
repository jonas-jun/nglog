CREATE TABLE entries (
  id TEXT PRIMARY KEY NOT NULL,
  recorded_date TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  milestone_label TEXT,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX entries_active_by_date ON entries (recorded_date DESC) WHERE deleted_at IS NULL;

CREATE TABLE media (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES entries (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  kind TEXT NOT NULL CHECK (kind IN ('photo', 'video')),
  original_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  width INTEGER NOT NULL CHECK (width > 0),
  height INTEGER NOT NULL CHECK (height > 0),
  duration_sec REAL CHECK (duration_sec >= 0),
  taken_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX media_by_entry_position ON media (entry_id, position);

CREATE TABLE time_capsules (
  id TEXT PRIMARY KEY NOT NULL,
  sender_name TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  unlock_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
