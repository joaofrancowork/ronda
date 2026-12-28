# 1. The database decides who sees what

**Decision.** Every request runs in a transaction as the role `ronda_app`, with the person's id in a
transaction-local setting. Row level security in PostgreSQL limits each table to that person's ward.
The API has no `where ward_id = …` to forget.

**Why.** Reading the wrong patient's record is the worst bug this product could have, and a missing
filter is an easy one to write. With the rule in one place, a new query is safe by default. The tests
query the tables directly as `ronda_app` to prove it, and a test on a real server sends forty requests
over shared connections to show that identities do not leak between them.

**Cost.** Policies run on every row, and mistakes show up as missing data instead of errors. The
function that reads `ward_staff` has to be `security definer`, so it also fixes its `search_path`.
