# CRM config scripts

The automations, tags and quick replies that make up SVBTL CRM's WhatsApp
behaviour are **account data in Supabase, not code**. `CUSTOMIZATIONS.md`
section 5 describes them in prose; these scripts are how they are backed up,
checked and changed.

The previous generation of this tooling was kept outside the repo and is gone.
That is why these live here.

They read `.env.local` at the repo root for `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`. They never print a key, and they hold no secret of
their own.

## The scripts

```powershell
node scripts/crm-config/backup.mjs
```

Dumps automations, steps, tags, quick replies, templates and flows to
`backups/crm-config-<ISO>.json`, and refreshes `backups/latest.json`, which the
other scripts read. The dumps are gitignored; the tooling is not.

```powershell
node scripts/crm-config/simulate.mjs
node scripts/crm-config/simulate.mjs --collisions
node scripts/crm-config/simulate.mjs "cctv quote"
```

Replays typed messages and **every button label and list row currently in the
estate** against the saved config, under four tag states (no tags, Studio
Customer, Studio Owner, SmartNest). For each it applies the engine's real
matching and priority rules, then walks the step tree to see what would
actually be sent.

It flags two things: a **COLLISION** (two automations both reply) and a
**NO REPLY** (a menu row or button that leads nowhere). Exit code is non-zero
when either is found, so it can gate an apply.

```powershell
node scripts/crm-config/watch-logs.mjs
node scripts/crm-config/watch-logs.mjs 40
```

Shows the most recent automation runs, newest last: which automation fired,
how many steps ran, whether it actually replied or stood aside, and the Meta
error if a send failed. Read-only. Use it straight after a live test from a
handset — a run that shows `silent` is usually a silence condition doing its
job, not a fault.

```powershell
node scripts/crm-config/apply-tags.mjs
node scripts/crm-config/apply-tags.mjs --confirm
```

Creates any tag in `config/tags.json` that doesn't exist. Dry run by default;
`--confirm` backs up first, then writes. Additive and idempotent — an existing
tag is never renamed, recoloured or deleted.

## Keeping the simulator honest

`lib/match.mjs` **copies** three pure functions from
`src/lib/automations/engine.ts` — `matchesWholeWord`, `triggerMatches` and
`pickByKeywordPriority` — because engine.ts can't be imported from a plain
`.mjs` script (TypeScript, `@/` aliases, Supabase client at module load).

A copy drifts. So `checkParity()` hashes those functions in the real engine and
compares against `lib/engine-parity.json`, recorded on first run. If anyone
changes the engine's matching, every script here fails with a message saying
what moved. **Do not apply anything until that is clean** — a simulation run
against stale logic is worse than no simulation.

The condition mirror covers `message_content`, `tag_presence` and `any_tag`.
`time_of_day` and `contact_field` can't be decided offline and are reported as
undecidable rather than guessed.

## Rules

- **Back up before every write.** The apply scripts do it themselves.
- **Simulate before every write** that touches keywords or conditions.
- There is **one live Supabase project and no staging.** Dry run first, always.
- Update `CUSTOMIZATIONS.md` section 5 after anything lands.
