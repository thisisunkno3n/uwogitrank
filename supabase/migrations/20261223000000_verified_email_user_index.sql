-- Optional. The app works the same without it, and it is safe to re-run.
-- GET /api/me looks up a student's email by user_id, and verified_emails is only indexed by email.
-- The other hot reads already have an index:
--   endorsements:   primary key (endorser_id, endorsee_id) and endorsements_endorsee_idx
--   stat_snapshots: primary key (user_id, captured_on)
--   users by login: users_login_lower_idx
-- The leaderboard reads every listed student, so an index on scores, faculty, or program would not be used.

create index if not exists verified_emails_user_idx on verified_emails (user_id, verified_at desc);
