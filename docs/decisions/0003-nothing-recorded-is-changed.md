# 3. Nothing recorded is changed

**Decision.** `events` accepts inserts only, enforced by a trigger. A task is done when an event says
so, with a unique index so that it happens once. A signed handover cannot be edited. When something
new is recorded it goes out of date, and a new one replaces it while the old one is kept.

**Why.** Clinical records are evidence. "Who knew what, and when" has to have an answer.

**Cost.** Corrections need a new entry, and Ronda does not have a screen for them yet.
