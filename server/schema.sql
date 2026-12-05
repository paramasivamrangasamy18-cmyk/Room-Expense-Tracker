-- Room Expense Splitter schema (Postgres / Neon). Safe to run more than once.
-- Money is stored in paise (integer) to avoid rounding errors.

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rooms (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL,
  invite_code      text NOT NULL UNIQUE,
  admin_user_id    uuid NOT NULL REFERENCES users(id),
  fund_keeper_id   uuid,               -- member id; defaults to the admin's member
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS members (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id),     -- null for a roommate without the app
  name        text NOT NULL,
  odd_man     boolean NOT NULL DEFAULT false,
  joined_on   date NOT NULL,
  left_on     date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id)
);

-- Common monthly charges (rent, Wi-Fi, maid...). Amount history lives in charge_amounts.
CREATE TABLE IF NOT EXISTS charges (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id      uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name         text NOT NULL,
  category     text NOT NULL DEFAULT 'Rent',
  paid_by      uuid REFERENCES members(id),
  varies       boolean NOT NULL DEFAULT false,  -- amount entered each month (e.g. electricity)
  start_month  char(7) NOT NULL,                -- YYYY-MM
  end_month    char(7),                         -- last month it applies, null = ongoing
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS charge_amounts (
  charge_id   uuid NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
  from_month  char(7) NOT NULL,
  amount      bigint NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (charge_id, from_month)
);

CREATE TABLE IF NOT EXISTS entries (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id       uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  spent_on      date NOT NULL,
  month         char(7) NOT NULL,             -- YYYY-MM of spent_on
  description   text NOT NULL,
  category      text NOT NULL,
  amount        bigint NOT NULL CHECK (amount >= 0),
  is_common     boolean NOT NULL DEFAULT true,
  paid_by       uuid REFERENCES members(id),  -- null when paid by the room fund
  paid_by_fund  boolean NOT NULL DEFAULT false,
  skipped       boolean NOT NULL DEFAULT false,
  charge_id     uuid REFERENCES charges(id) ON DELETE SET NULL,
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS entries_room_month ON entries (room_id, month);
CREATE UNIQUE INDEX IF NOT EXISTS entries_charge_month ON entries (charge_id, month) WHERE charge_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS entry_people (
  entry_id   uuid NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  member_id  uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (entry_id, member_id)
);

-- Settle-up payments marked as done.
CREATE TABLE IF NOT EXISTS payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id      uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  month        char(7) NOT NULL,
  from_member  uuid NOT NULL REFERENCES members(id),
  to_member    uuid NOT NULL REFERENCES members(id),
  amount       bigint NOT NULL CHECK (amount > 0),
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_room_month ON payments (room_id, month);
