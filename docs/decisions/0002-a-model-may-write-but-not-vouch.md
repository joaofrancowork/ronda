# 2. A model may write, but not vouch

**Decision.** Claude can write the first draft. Plain code then checks it, the same way it checks an
edit made by a person: each sentence must cite entries that exist, and every number in it must appear
in those entries. Sentences that fail are dropped. Allergies, high scores and late tasks that no
sentence cites are listed as left out, and block the signature. A person signs and another accepts.

**Why.** A fluent handover with one wrong dose is worse than none. Asking a second model to check the
first gives another opinion. Comparing numbers gives a fact.

**Cost.** The check does not understand meaning. "Pulse 112" would pass where the record says a
temperature of 112, if both were in the cited entry, and a wrong word without a number passes too.
That is why the source is shown next to each sentence, and why the signature stays with a person.

**When Claude fails.** A refusal, a cut-off answer or an outage falls back to a draft written by fixed
rules. The page says which of the two wrote it.
