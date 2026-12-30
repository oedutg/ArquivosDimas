-- Expand allowed identity providers without replacing account IDs or order ownership.
CREATE TABLE owner_customer_identities_v2 (
 subject TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES owner_customer_accounts(id),
 provider TEXT NOT NULL CHECK(provider IN ('manual','google','microsoft')), email TEXT NOT NULL,
 UNIQUE(account_id,provider)
);
INSERT INTO owner_customer_identities_v2(subject,account_id,provider,email)
 SELECT subject,account_id,provider,email FROM owner_customer_identities;
DROP TABLE owner_customer_identities;
ALTER TABLE owner_customer_identities_v2 RENAME TO owner_customer_identities;
