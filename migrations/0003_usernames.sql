-- Allow users to sign in with a stable username as well as their email.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS username text;

-- Backfill existing accounts from the part before @. The partial unique index
-- keeps the migration safe even when two legacy emails share that local part.
UPDATE profiles p
SET username = lower(regexp_replace(split_part(u.email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
FROM "user" u
WHERE u.id = p.user_id
  AND p.username IS NULL
  AND split_part(u.email, '@', 1) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_unique_idx
  ON profiles (lower(username))
  WHERE username IS NOT NULL;
