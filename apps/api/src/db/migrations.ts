import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export const migrations = {
  "0001_init": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`
    yield* sql`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sub text NOT NULL UNIQUE,
        email text NOT NULL,
        name text NOT NULL,
        carry_mode text NOT NULL DEFAULT 'auto',
        created_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`CREATE INDEX users_email_idx ON users (lower(email))`
    yield* sql`
      CREATE TABLE sessions (
        token_hash text PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      )`
    yield* sql`
      CREATE TABLE auth_states (
        state text PRIMARY KEY,
        verifier text NOT NULL,
        nonce text NOT NULL,
        return_to text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`
      CREATE TABLE notes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL DEFAULT '',
        date date NOT NULL,
        time text NOT NULL DEFAULT '',
        text text NOT NULL DEFAULT '',
        tags jsonb NOT NULL DEFAULT '[]',
        people jsonb NOT NULL DEFAULT '[]',
        public_token text UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`
      CREATE TABLE note_shares (
        note_id uuid NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        email text NOT NULL,
        PRIMARY KEY (note_id, email)
      )`
    yield* sql`
      CREATE TABLE tasks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL,
        status text NOT NULL DEFAULT 'todo',
        prev_status text,
        day date,
        tags jsonb NOT NULL DEFAULT '[]',
        people jsonb NOT NULL DEFAULT '[]',
        notes text NOT NULL DEFAULT '',
        slip int NOT NULL DEFAULT 0,
        source_note_id uuid REFERENCES notes(id) ON DELETE SET NULL,
        source_index int,
        source_raw text,
        done_on date,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`CREATE INDEX tasks_user_idx ON tasks (user_id, status, day)`
    yield* sql`CREATE INDEX tasks_source_idx ON tasks (source_note_id)`
    yield* sql`
      CREATE TABLE task_deps (
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        depends_on uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        PRIMARY KEY (task_id, depends_on)
      )`
    yield* sql`
      CREATE TABLE views (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name text NOT NULL,
        group_by text NOT NULL,
        filter text NOT NULL DEFAULT '',
        hide_done boolean NOT NULL DEFAULT true,
        blockers_only boolean NOT NULL DEFAULT false,
        public_token text UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`
      CREATE TABLE view_shares (
        view_id uuid NOT NULL REFERENCES views(id) ON DELETE CASCADE,
        email text NOT NULL,
        PRIMARY KEY (view_id, email)
      )`
  }),
  "0002_archive": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE tasks ADD COLUMN archived_at timestamptz`
    yield* sql`ALTER TABLE notes ADD COLUMN archived_at timestamptz`
    yield* sql`CREATE INDEX tasks_archived_idx ON tasks (user_id, archived_at)`
  }),
  "0003_passwords": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE users ADD COLUMN password_hash text`
    yield* sql`CREATE UNIQUE INDEX users_password_email_idx ON users (lower(email)) WHERE password_hash IS NOT NULL`
  }),
  "0004_task_events": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`
      CREATE TABLE task_events (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind text NOT NULL,
        day date NOT NULL,
        from_day date,
        to_day date,
        created_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`CREATE INDEX task_events_task_idx ON task_events (task_id)`
    yield* sql`CREATE INDEX task_events_day_idx ON task_events (user_id, day)`
    yield* sql`CREATE INDEX task_events_from_day_idx ON task_events (user_id, from_day)`
    yield* sql`
      INSERT INTO task_events (task_id, user_id, kind, day, created_at)
      SELECT id, user_id, 'done', done_on, updated_at FROM tasks WHERE status = 'done' AND done_on IS NOT NULL`
  }),
  "0005_api_tokens": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`
      CREATE TABLE api_tokens (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name text NOT NULL,
        token_hash text NOT NULL UNIQUE,
        hint text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_used_at timestamptz
      )`
    yield* sql`CREATE INDEX api_tokens_user_idx ON api_tokens (user_id)`
  }),
  // Everything that exists before the split counts as work: the safe side when sharing a screen.
  "0006_areas": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE users ADD COLUMN default_area text NOT NULL DEFAULT 'work' CHECK (default_area IN ('personal', 'work'))`
    yield* sql`ALTER TABLE tasks ADD COLUMN area text NOT NULL DEFAULT 'work' CHECK (area IN ('personal', 'work'))`
    yield* sql`ALTER TABLE notes ADD COLUMN area text NOT NULL DEFAULT 'work' CHECK (area IN ('personal', 'work'))`
  }),
  "0007_rituals": Effect.gen(function*() {
    const sql = yield* SqlClient.SqlClient
    yield* sql`ALTER TABLE notes ADD COLUMN kind text NOT NULL DEFAULT 'meeting' CHECK (kind IN ('meeting', 'retro'))`
    yield* sql`ALTER TABLE notes ADD CONSTRAINT notes_retro_is_work CHECK (kind <> 'retro' OR area = 'work')`
    yield* sql`CREATE INDEX notes_retro_idx ON notes (user_id, date) WHERE kind = 'retro'`
    yield* sql`
      CREATE TABLE retro_points (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        text text NOT NULL,
        day date NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`
    yield* sql`CREATE INDEX retro_points_user_idx ON retro_points (user_id, day)`
  })
}
