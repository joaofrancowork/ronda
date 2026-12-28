# Ronda

Shift handover for hospital wards. Every sentence points at the record it came from, and nothing
important can be left out by accident.

**[Open the demo](https://joaofrancowork.github.io/ronda/)**. It runs entirely in your browser, on an
invented ward. Be Marta and sign a handover, then be Tiago and accept it.

![A ward of eight beds on a timeline, with one patient's handover open at the side](docs/images/day.png)

## The problem

Twice a day a nurse tells another everything that matters about eight or more people, often from
memory and at the end of twelve hours. What goes wrong is rarely dramatic: a dose said as 500 when it
was 750, an allergy nobody mentioned, blood cultures that everyone thought were taken.

## What it does

|                          |                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Sees the ward at once    | One line per bed: how the early warning score moved, what was given, what is late.          |
| Shows the trend          | Oxygen, breathing, pulse, pressure and temperature, coloured by what they add to the score. |
| Shows its sources        | Open a sentence and its evidence lights up on the timeline.                                 |
| Refuses invented numbers | Change 750 mg to 500 mg and it will not save, because the record says 750.                  |
| Refuses silence          | Without the allergy, the high score or the late task, the handover cannot be signed.        |
| Knows when it is old     | Record something after signing and the handover is out of date, for both people.            |
| Keeps two people in it   | The shift that is leaving writes and signs. The one arriving reads and accepts.             |
| Follows the shift        | The page is light for the day nurse and dark for the night nurse.                           |

![The same ward on the night shift, in dark colours](docs/images/night.png)

## How it works

| Part      | What is there                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------- |
| Domain    | TypeScript without dependencies: the NEWS2 score, evidence, the drafting rules and the review. |
| API       | Hono on Node, Zod at the edge, errors as `application/problem+json`.                           |
| Data      | PostgreSQL with row level security by ward, an append-only record and optimistic locking.      |
| Drafting  | Claude with structured output, checked by the same code that checks people. Off by default.    |
| Interface | React 19 and plain CSS.                                                                        |

In the demo, the same API and the same SQL run in a Web Worker on PostgreSQL compiled to WebAssembly.
There, drafts are written by fixed rules and not by a model, and the page says so.

The decisions worth arguing about are written down:
[the database decides who sees what](docs/decisions/0001-the-database-decides-who-sees-what.md),
[a model may write but not vouch](docs/decisions/0002-a-model-may-write-but-not-vouch.md),
[nothing recorded is changed](docs/decisions/0003-nothing-recorded-is-changed.md).

## Does it work?

| Checked               | How                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------- |
| The score             | Every edge of every band in the published NEWS2 chart.                              |
| The review            | Property tests change a number in a true sentence and expect a refusal, every time. |
| Access and signatures | Through the HTTP API and again directly in SQL, past the API.                       |
| Two people at once    | On a real PostgreSQL server in CI: one dose out of eight simultaneous clicks.       |
| The interface         | Playwright on desktop and phone, with axe accessibility checks by day and by night. |

The Claude drafter is tested against recorded shapes of the API's answers. Its writing has not been
measured on real wards, and I make no claim about it.

## Run it

```bash
npm install
npm run dev          # the demo, with nothing else to install
npm test
npm run e2e
```

With a real server and database:

```bash
export JWT_SECRET="$(openssl rand -hex 32)"
docker compose up --build
VITE_API_URL=http://localhost:8787 npm run dev
echo "http://localhost:5173/#token=$(npm run --silent token -- marta)"   # stands in for sign-in
```

To draft with Claude, set `DRAFT_WITH_CLAUDE=true` and give the server credentials. It costs money, and
the model keeps requests for 30 days, so real patient data would need an agreement first. Names are
never sent.

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

## What it does not do

It is not a medical device and has not been used in a hospital. The score uses oxygen scale 1 only.
There is no screen for corrections or admissions, and no sign-in page.

## About

Designed and built by [João Franco](https://joaopgfranco.pt), working with Claude Code. NEWS2 is
published by the Royal College of Physicians. The ward and everyone in it are invented. MIT licence.
