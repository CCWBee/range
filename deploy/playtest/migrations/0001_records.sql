-- One row for each record the page sent. `session` is made afresh each time the page loads and says nothing about who had it open.
CREATE TABLE records (session TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (session, seq)) WITHOUT ROWID;
CREATE INDEX records_at ON records (at);
-- What each day has taken, against the most it may.
CREATE TABLE days (day INTEGER PRIMARY KEY, bytes INTEGER NOT NULL);
-- A row that is really added is charged to its day; one that was there already is not.
CREATE TRIGGER charged AFTER INSERT ON records BEGIN
  INSERT INTO days (day, bytes) VALUES (NEW.at / 86400000, LENGTH(NEW.body)) ON CONFLICT (day) DO UPDATE SET bytes = bytes + LENGTH(NEW.body);
END;
