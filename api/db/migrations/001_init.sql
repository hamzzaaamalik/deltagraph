CREATE TABLE objects (
  id SERIAL PRIMARY KEY,
  key TEXT UNIQUE NOT NULL,      -- e.g. src/custom/ZPRICING_CALC.ts#price()
  type TEXT NOT NULL,            -- file|function|table|column|job|config
  name TEXT NOT NULL,            -- human-readable label
  path TEXT,                     -- file path if applicable
  tags TEXT[] DEFAULT '{}',      -- e.g. {'custom','sql','etl'}
  meta JSONB DEFAULT '{}'        -- {language, signature, lineStart, lineEnd}
);

CREATE TABLE edges (
  src INTEGER REFERENCES objects(id) ON DELETE CASCADE,
  dst INTEGER REFERENCES objects(id) ON DELETE CASCADE,
  rel TEXT NOT NULL,             -- calls|imports|reads|writes|uses|emits
  PRIMARY KEY (src, dst, rel)
);

CREATE TABLE deltas (
  object_id INTEGER REFERENCES objects(id) ON DELETE CASCADE,
  delta_type TEXT NOT NULL,      -- added|removed|modified|override
  details JSONB NOT NULL,        -- {baselineSig:'', currentSig:''}
  PRIMARY KEY (object_id, delta_type)
);

CREATE TABLE qlog (
  id BIGSERIAL PRIMARY KEY,
  ts TIMESTAMPTZ DEFAULT now(),
  api_key TEXT,
  question TEXT NOT NULL,
  answer JSONB NOT NULL
);

CREATE INDEX ON objects (type);
CREATE INDEX ON objects USING gin(tags);
CREATE INDEX ON edges (src);
CREATE INDEX ON edges (dst);