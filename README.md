# nemesis-tracker
Nemesis Tracker is a LoL data platform that identifies player weaknesses. It reveals your "Player Nemesis", ranks performance against champion classes, and generates dynamic gamified missions. By queuing your last 300 ranked matches, the system updates statistics in real time to fuel your progression.

Champion classes come from Riot's versioned Data Dragon catalog. The first tag
is used as the primary class, so each opponent matchup belongs to exactly one
category; secondary tags remain in the bundled catalog. The API checks for the
latest catalog at startup and retries when it encounters an unmapped champion
(at most once per minute). If Riot is unavailable, it keeps the verified bundled
catalog. Unresolved champions produce an explicit HTTP 503 instead of invented
classes or incomplete statistics. Existing matchups are reclassified on read.
