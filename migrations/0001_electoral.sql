CREATE TABLE universities (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE periods (id TEXT PRIMARY KEY);
CREATE TABLE constituencies (id TEXT PRIMARY KEY);
CREATE TABLE organs (id TEXT PRIMARY KEY);
CREATE TABLE sources (
  file TEXT PRIMARY KEY, sha256 TEXT NOT NULL, university TEXT NOT NULL REFERENCES universities(id),
  period TEXT NOT NULL REFERENCES periods(id)
);
CREATE TABLE councils (
  name TEXT PRIMARY KEY, organ TEXT NOT NULL REFERENCES organs(id)
);
CREATE TABLE faculties (id TEXT PRIMARY KEY, university TEXT NOT NULL REFERENCES universities(id), name TEXT NOT NULL);
CREATE TABLE programs (id TEXT PRIMARY KEY, university TEXT NOT NULL REFERENCES universities(id), name TEXT NOT NULL, faculty TEXT REFERENCES faculties(id));
CREATE TABLE elections (
  id TEXT PRIMARY KEY, period TEXT NOT NULL REFERENCES periods(id), organ TEXT NOT NULL REFERENCES organs(id),
  council TEXT NOT NULL REFERENCES councils(name), "group" TEXT NOT NULL REFERENCES constituencies(id),
  candidacies INTEGER, candidate_votes INTEGER, blank INTEGER, null_votes INTEGER, unmarked INTEGER,
  voters INTEGER, census INTEGER, file TEXT NOT NULL REFERENCES sources(file), row INTEGER NOT NULL, note TEXT,
  source_ratio REAL, event TEXT, faculty TEXT REFERENCES faculties(id), program TEXT REFERENCES programs(id),
  UNIQUE(file,row)
);
CREATE INDEX elections_filters ON elections(period,"group",organ,council);
CREATE TABLE source_rows (file TEXT REFERENCES sources(file), sheet TEXT, row INTEGER, cells TEXT NOT NULL, PRIMARY KEY(file,sheet,row));
CREATE TABLE quality_findings (file TEXT REFERENCES sources(file), sheet TEXT, row INTEGER, detail TEXT, severity TEXT);
