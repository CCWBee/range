-- One row for each record the page sent. `session` is made afresh each time the page loads and says nothing about who had it open.
CREATE TABLE records (session TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (session, seq)) WITHOUT ROWID;
CREATE INDEX records_at ON records (at);
-- What each day has taken, against the most it may.
CREATE TABLE days (day INTEGER PRIMARY KEY, bytes INTEGER NOT NULL);
