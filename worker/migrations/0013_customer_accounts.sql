-- Keep legacy subjects and order ownership intact. Never join on email.
CREATE TABLE IF NOT EXISTS owner_customer_accounts (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, email_verified INTEGER NOT NULL DEFAULT 0,
 phone TEXT NOT NULL DEFAULT '', telegram TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '',
 created_at INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS owner_customer_identities (
 subject TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES owner_customer_accounts(id),
 provider TEXT NOT NULL CHECK(provider IN ('manual','google')), email TEXT NOT NULL,
 UNIQUE(account_id,provider)
);
INSERT OR IGNORE INTO owner_customer_accounts(id,name,email,created_at)
 SELECT 'manual:'||id,name,email,created_at FROM owner_site_accounts;
INSERT OR IGNORE INTO owner_customer_identities(subject,account_id,provider,email)
 SELECT 'manual:'||id,'manual:'||id,'manual',email FROM owner_site_accounts;
INSERT OR IGNORE INTO owner_customer_accounts(id,name,email,email_verified,created_at)
 SELECT i.google_sub,coalesce(json_extract(o.data,'$.user.name'),''),coalesce(json_extract(o.data,'$.user.email'),''),1,i.created_at
 FROM owner_order_identity i JOIN owner_orders o ON o.id=i.order_id
 WHERE i.google_sub NOT LIKE 'manual:%' AND json_valid(o.data) AND json_extract(o.data,'$.user.provider')='google'
 ORDER BY i.created_at DESC;
INSERT OR IGNORE INTO owner_customer_accounts(id,name,email,email_verified,created_at)
 SELECT google_sub,coalesce(json_extract(profile,'$.name'),''),coalesce(json_extract(profile,'$.email'),''),1,expires_at-28800
 FROM owner_site_sessions WHERE google_sub NOT LIKE 'manual:%' AND json_valid(profile) AND json_extract(profile,'$.provider')='google'
 ORDER BY expires_at DESC;
INSERT OR IGNORE INTO owner_customer_identities(subject,account_id,provider,email)
 SELECT id,id,'google',email FROM owner_customer_accounts WHERE id NOT LIKE 'manual:%';
