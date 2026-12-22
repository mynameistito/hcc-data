CREATE TABLE ingestion_jobs (
  id TEXT PRIMARY KEY,
  dataset TEXT NOT NULL,
  revision TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('full', 'refresh')),
  base_generation INTEGER NOT NULL DEFAULT 0,
  base_version TEXT,
  cursor INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  version TEXT,
  failure TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX ingestion_one_pending_job ON ingestion_jobs(dataset) WHERE status = 'pending';
CREATE INDEX ingestion_recent_jobs ON ingestion_jobs(dataset, created_at DESC);

CREATE TABLE ingestion_releases (
  dataset TEXT NOT NULL,
  version TEXT NOT NULL,
  revision TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES ingestion_jobs(id),
  PRIMARY KEY (dataset, version)
);

CREATE TABLE ingestion_active (
  dataset TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  generation INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('promote', 'rollback')),
  switched_at TEXT NOT NULL,
  FOREIGN KEY (dataset, version) REFERENCES ingestion_releases(dataset, version)
);

CREATE TABLE ingestion_history (
  dataset TEXT NOT NULL,
  generation INTEGER NOT NULL,
  version TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  switched_at TEXT NOT NULL,
  PRIMARY KEY (dataset, generation)
);

CREATE TRIGGER ingestion_activate AFTER INSERT ON ingestion_active
BEGIN
  INSERT INTO ingestion_history VALUES (
    NEW.dataset, NEW.generation, NEW.version, NEW.actor, NEW.action, NEW.switched_at
  );
END;

CREATE TRIGGER ingestion_switch AFTER UPDATE ON ingestion_active
BEGIN
  INSERT INTO ingestion_history VALUES (
    NEW.dataset, NEW.generation, NEW.version, NEW.actor, NEW.action, NEW.switched_at
  );
END;
