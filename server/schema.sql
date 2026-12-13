-- CreatorHub schema version 1. Changes to existing schemas must use numbered migrations.
CREATE TABLE IF NOT EXISTS ch_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  handle TEXT NOT NULL,
  tagline TEXT NOT NULL,
  bio TEXT NOT NULL,
  avatar_url TEXT NOT NULL,
  response_time_label TEXT NOT NULL,
  crm_webhook_url TEXT NOT NULL DEFAULT '',
  admin_credential_hash TEXT
);
CREATE TABLE IF NOT EXISTS ch_services (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
  price_rub INTEGER NOT NULL, execution_days INTEGER NOT NULL, image_url TEXT NOT NULL,
  active BOOLEAN NOT NULL, instructions_hint TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS ch_orders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, user_name TEXT NOT NULL, telegram_username TEXT NOT NULL,
  telegram_chat_id TEXT, service_id TEXT, idea_id TEXT, title TEXT NOT NULL, custom_instructions TEXT NOT NULL,
  amount_rub INTEGER NOT NULL, payment_method TEXT, payment_status TEXT, accepted_at TIMESTAMPTZ,
  execution_days INTEGER, payment_id TEXT, payment_confirmation_url TEXT, status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL, paid_at TIMESTAMPTZ, deadline_at TIMESTAMPTZ, completed_at TIMESTAMPTZ,
  delivery_note TEXT, delivery_url TEXT
);
CREATE INDEX IF NOT EXISTS ch_orders_user_id_idx ON ch_orders(user_id);
CREATE TABLE IF NOT EXISTS ch_ideas (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, user_name TEXT NOT NULL, telegram_username TEXT NOT NULL,
  telegram_chat_id TEXT, title TEXT NOT NULL, description TEXT NOT NULL, proposed_price_rub INTEGER NOT NULL,
  counter_price_rub INTEGER, author_comment TEXT, status TEXT NOT NULL, linked_order_id TEXT,
  created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ch_ideas_user_id_idx ON ch_ideas(user_id);
CREATE TABLE IF NOT EXISTS ch_messages (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, user_name TEXT NOT NULL, sender_role TEXT NOT NULL,
  text TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS ch_messages_user_id_idx ON ch_messages(user_id);
CREATE TABLE IF NOT EXISTS ch_broadcasts (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL, target_segment TEXT NOT NULL,
  button_text TEXT, delivered_in_app_count INTEGER NOT NULL, delivered_telegram_count INTEGER NOT NULL,
  recipient_ids TEXT[], created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS ch_crm_logs (
  id TEXT PRIMARY KEY, event TEXT NOT NULL, order_id TEXT, idea_id TEXT, summary TEXT NOT NULL,
  webhook_status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS ch_telegram_users (
  user_id TEXT PRIMARY KEY, user_name TEXT NOT NULL, telegram_username TEXT NOT NULL,
  chat_id TEXT, last_seen_at TIMESTAMPTZ NOT NULL
);
INSERT INTO ch_settings (id, name, handle, tagline, bio, avatar_url, response_time_label)
VALUES (1, 'Ваш креатор', '@creator', 'Персональные услуги', 'Добавьте описание в админке.', '', 'Срок указан в услуге')
ON CONFLICT (id) DO NOTHING;

-- Durable notifications; the business event and queue entry commit together.
CREATE TABLE IF NOT EXISTS ch_telegram_outbox (
  id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), lease_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), sent_at TIMESTAMPTZ,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS ch_telegram_outbox_due_idx ON ch_telegram_outbox(status, next_attempt_at);
