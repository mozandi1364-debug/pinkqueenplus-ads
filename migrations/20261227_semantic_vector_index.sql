CREATE TABLE IF NOT EXISTS pp_semantic_vector_index (
  listing_id TEXT PRIMARY KEY,
  vector_id TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL DEFAULT '',
  indexed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pp_semantic_vector_index_vector_id
  ON pp_semantic_vector_index(vector_id);
