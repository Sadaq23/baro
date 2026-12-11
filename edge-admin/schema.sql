CREATE TABLE IF NOT EXISTS users (
  phone TEXT PRIMARY KEY,
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',       -- 'free' | 'pro'
  expires_at INTEGER NOT NULL DEFAULT 0,   -- Unix ms
  device_ids TEXT NOT NULL DEFAULT '[]',   -- JSON array (max 2 devices)
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS login_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  platform TEXT NOT NULL,                  -- 'android' | 'ios' | 'web'
  device_id TEXT NOT NULL,
  logged_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_logs_time ON login_logs(logged_at DESC);
