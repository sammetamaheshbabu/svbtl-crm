# First-message rebuild + GooTo.live and QE Bill branches

**APPLIED 2026-12-18.** Everything in sections 3–8 is live: 25 automations created,
6 updated, 1 retired, 8 tags added — 58 automations became 83. `CUSTOMIZATIONS.md`
section 5 is the maintained record; this file is kept as the reasoning behind it.
What is still open is in §11 and in "Not covered yet" in that section.

Two things changed during the build and are worth carrying forward:

- **QE Bill · Welcome ended up at `low`, not `normal`.** At `normal` it won the tier
  against SmartNest · Welcome (`low`) on "quotation for cctv", then silenced itself on
  "cctv" — so *nothing* replied. Silence conditions only resolve ties **within** a tier,
  because `pickByKeywordPriority` filters before any step runs. A welcome that overlaps
  another department's vocabulary belongs in the same tier as that department's welcome.
- **GooTo · Welcome had to stay at `normal`** for the same reason, in reverse: it has to
  compete evenly with Studio's wedding keywords, so that Studio's new silence conditions
  can hand "wedding live stream" over instead of swallowing it.

---

## 1. Why

Read from the live database on 2026-12-18 (read-only): **58 automations, 297
steps, 26 tags, 15 quick replies, 10 approved templates.** All 58 are
`keyword_match` and all are active. `ai_configs` is empty — the AI assistant has
never been configured. The one flow, "Welcome menu", is still a `draft` and has
never executed.

The greeting ("Categorise 1", `lowest`, on hi / hii / hey / hello / namaste) is:

```
Welcome to SVB Tech Labs!
We're happy to assist you. How can I help you today?
[EduSMS] [Studio] [Other]
    └ Other → [AioT] [App Development] [More Options]
                                            └ "Sure! Please tell us briefly
                                               what you're looking for…"  ← dead end
```

**The menu is stale, not just small.** It was built on 2026-10-24. SmartNest
arrived 2026-10-29 and Marketing 2026-10-31, and neither was ever added to it.
So **37 of the 58 automations are unreachable from the menu** — a customer only
finds them by typing the right word. A customer who wants CCTV taps Other →
AIoT and gets a one-line "our team will contact you", never the six-answer
SmartNest branch sitting right there. GooTo.live, QE Bill, My Pg Hub, RollCast
and Pocket CRM have no automation at all.

## 2. Decisions taken (2026-12-18)

| | Decision |
|---|---|
| Menu shape | One WhatsApp **list**, rows named by **product / service** |
| Rows | The ten in §3 — Pocket CRM, Luvvone, Grupdo and Machine Health Monitor stay off |
| AI | **No AI.** Menu and keywords only; `ai_configs` stays empty |
| GooTo families | **Capture the lead** and refer them to a streaming agency |
| QE Bill sign-up | **Works** — custom SMTP is fixed, so we send people to register |

## 3. The new first message

Replaces the three buttons in "Categorise 1". Stored the way SmartNest · Welcome
already is: `send_buttons` with `kind: "list"` and `sections`.

Body:

```
Welcome to SVB Tech Labs! 👋

We build software products, and we run photography, CCTV and digital
marketing services for businesses in Visakhapatnam and across India.

Tap View options and pick what you need — or just type your question
and our team will reply.

https://www.svbtechlabs.com
```

Button label: **View options**

| Section | Row id | Title | Description |
|---|---|---|---|
| Services | `svc_studio` | Studio Photography | Weddings, events, products, portraits |
| | `svc_smartnest` | SmartNest CCTV | Installation, AMC, repair and remote viewing |
| | `svc_marketing` | Digital Marketing | Ads, social media, SEO, WhatsApp & RCS |
| | `svc_appweb` | App & Web Development | Websites, mobile apps, custom software |
| Products | `prd_edusms` | EduSMS.ai | AI-powered school ERP |
| | `prd_gooto` | GooTo.live | Event pages with live streaming |
| | `prd_qebill` | QE Bill | Free GST billing and quotations |
| | `prd_mypghub` | My Pg Hub | PG and hostel management |
| | `prd_rollcast` | RollCast | Thermal receipt printing from any app |
| Anything else | `oth_more` | Something else | Tell us and we'll point you the right way |

Limits checked: 10 rows (max 10); every title ≤ 24 characters ("App & Web
Development" is 21); every description ≤ 72; button label ≤ 20; body ≤ 1024.

**Returning contacts.** Today anyone with a tag gets "Welcome back! … our team
will reply to you shortly" and no menu. The `any_tag` branch stays, but the
message becomes "Welcome back! 😊 Our team will reply to you shortly — or tap
View options if you need something else" **with the same list attached**, so a
returning customer can self-serve instead of waiting. One edit reverts this if
you'd rather leave returning customers to an agent.

**Greeting keywords** widen from 5 to: hi, hii, hiii, hey, helo, hlo, hello,
namaste, namaskaram, vanakkam, good morning, good afternoon, good evening,
menu, start, options. Still `lowest`, so any real enquiry keyword silences it.

**Rejected:** triggering the menu from `first_inbound_message` so that *every*
new contact sees it. The engine's `pickByKeywordPriority` only arbitrates
between keyword automations — "other trigger types never compete and always
run" (`engine.ts:1139`). A first message of "I need CCTV" would get the menu
*and* the SmartNest reply. Widening the greeting keywords is the safe version.

## 4. Row routing

| Row | Goes to | Status |
|---|---|---|
| Studio Photography | `Studio · Photography enquiry` | works — "studio" already matches |
| SmartNest CCTV | `SmartNest · Welcome` | works — "cctv" already matches |
| Digital Marketing | `Marketing · Welcome` | works — "digital marketing" already matches |
| App & Web Development | `App Development Interest` | **needs keywords + a real reply** |
| EduSMS.ai | `EduSMS Interest` | **needs "edusms.ai" added** (today it is exact "EduSMS") |
| GooTo.live | `GooTo · Welcome` | **new** |
| QE Bill | `QE Bill · Welcome` | **new** |
| My Pg Hub | `My Pg Hub · Enquiry` | **new** |
| RollCast | `RollCast · Enquiry` | **new** |
| Something else | `More Options` (rewritten) | **needs rewrite** |

A tap sends both the row **title** as message text and the row **id** as
`interactive_reply_id`, so either trigger type works. We keep the estate's
existing idiom — `keyword_match` whose first keyword *is* the row title — so one
automation answers both the tap and the typed question.

## 5. GooTo.live branch (10 new automations)

Content comes from `D:\projects\GooTo\src\content\site\faqs.ts` (39 written
FAQs) and the product entry in `lib/data/products.ts`.

**Links.** `https://gooto.live` only. `www.svbtechlabs.com/products/gooto-live`
is written but **uncommitted and not deployed** — no CRM reply may link to it
until it ships.

**G1 · `GooTo · Welcome`** — priority `normal`, word match.
Keywords: gooto.live, gooto live, gooto, goto live, live stream, livestream,
live streaming, event streaming, stream my wedding, wedding live stream,
wedding streaming, webcast, stream the event.
Steps: `add_tag` New GooTo → `send_buttons` (3 buttons).

> Welcome to GooTo.live! 🎥
> One short link per event — a themed digital invitation, countdown, photo
> slideshow, venue directions and every live session on the same page. Guests
> open it in any phone browser, with no app to install.
>
> https://gooto.live
>
> First — which are you?
> `[I'm an agency]` `[It's my event]` `[More GooTo info]`

**G2 · `GooTo · Agency`** — exact "I'm an agency". Adds **GooTo Agency** +
New GooTo. 52 themes; several titled sessions (Haldi, Muhurtham, Reception);
YouTube, Facebook, Vimeo, direct HLS or the agency's own RTMP/RTMPS; short link
with WhatsApp preview card and QR for printed cards; **free one-to-one OBS,
vMix and Streamlabs training and 24/7 support**; accounts are created by our
team (no public sign-up); plans shared directly, based on the events covered.
Buttons: `[Arrange a Call Back]` `[More GooTo info]`.

**G3 · `GooTo · My own event`** — exact "It's my event". Adds **GooTo Family** +
New GooTo. Explains GooTo.live is the platform agencies use — the agency brings
cameras, operators and internet; GooTo provides the page guests open — then asks
for city and event date and offers to connect them with a streaming agency
covering their area. Buttons: `[Arrange a Call Back]` `[More GooTo info]`.

**G4 · `GooTo · More info`** — exact "More GooTo info". Sends the topic list:

1. What is GooTo.live · 2. How do I get started · 3. Plans and pricing ·
4. Event page and themes · 5. Live stream sessions · 6. Streaming software ·
7. How guests watch · 8. Private events · 9. Arrange a Call Back *(existing
automation handles this row)*

**G5–G12 · eight answers**, one per row, each `normal` and also matched by typed
phrasings, each ending `[Arrange a Call Back]` `[More GooTo info]`. Verbatim
positions taken from the FAQs:

- **Pricing**: no figures. "Plans for streaming agencies, shared directly, based
  on the events you cover. Training and 24/7 support are free." Same posture as
  SmartNest · CCTV cost.
- **Getting started / sign-up**: there is **no public sign-up**; the GooTo team
  creates every agency account. Never tell an agency to register themselves.
- **Not an agency ourselves**: GooTo is the platform, not the camera crew.

## 6. QE Bill branch (11 new automations)

Content from `D:\projects\QE Bill\docs\01-product-requirements.md`, `README.md`
and the product entry. Link: `https://qebill.svbtechlabs.com` only.

**Q1 · `QE Bill · Welcome`** — `normal`, word match.
Keywords: qe bill, qebill, billing software, billing app, gst billing, invoice
software, invoicing software, invoice app, gst invoice, tax invoice, quotation,
quotations, quotation software, proforma invoice, delivery challan, purchase
bill, bill book.
Silence conditions on cctv / photography / photoshoot / marketing, so a CCTV
customer asking for a "quote" still reaches SmartNest · CCTV cost.
Steps: `add_tag` New QE Bill → `send_buttons` `kind: list`.

> QE Bill — free billing software for Indian businesses 🧾
> Quotations, GST and non-GST invoices, proforma invoices, delivery challans
> and purchase bills, with a real drag-and-drop designer and professional PDFs
> that carry no advertising.
>
> Free to sign up and use — no card, no subscription.
> https://qebill.svbtechlabs.com
>
> Pick a question below, or just type yours.

Rows: 1. What is QE Bill · 2. Is it really free · 3. Documents I can make ·
4. Design my own invoice · 5. GST calculations · 6. Share on WhatsApp ·
7. Phone and computer · 8. How do I start · 9. Is my data safe ·
10. Arrange a Call Back

**Q2–Q11 · nine answers + `QE Bill · More info`**, each ending
`[Arrange a Call Back]` `[More QE Bill info]`. Grounded facts: nine built-in
designs on a 12-column grid, your own columns, logo and signature; CGST/SGST or
IGST from the place of supply, discounts apportioned to the paisa, amount in
words in Indian numbering; gap-free numbering per document type and financial
year; an issued document freezes its snapshot so changing a price or a design
never alters an invoice already with a customer; secure share links the customer
can accept or decline, with expiry and revoke; installable on a phone as a PWA.

**Two things the copy will not say** until you confirm them (§10): the exact
answer to *"what's the catch?"* beyond "it's ad-funded and the free tier is the
product", and any support email or phone number — QE Bill has none that I found.

## 7. My Pg Hub, RollCast, Something else

- **`My Pg Hub · Enquiry`** — my pg hub, mypghub, pg management, hostel
  management, pg software, hostel software, rent collection, pg rent. Links
  `https://www.mypghub.com` and the Play Store listing. Buttons:
  `[Arrange a Call Back]` `[Arrange a Live Demo]`.
- **`RollCast · Enquiry`** — rollcast, roll cast, thermal printer, thermal
  printing, receipt printing, bluetooth printer, print receipt. Play Store link.
  Same buttons.
- **`More Options`** (rewritten) — stops being a dead end: names what else we do
  (Pocket CRM, Luvvone, websites for photography studios, machine health
  monitoring), asks for one line about what they need, and says an agent will
  reply. A full second-level list for these is **phase 2**, out of scope here.

## 8. Changes to existing automations

| Automation | Change | Why |
|---|---|---|
| `Categorise 1` | New body, list, wider keywords, returning-contact branch | §3 |
| `Categorise 2` | **Deactivate** | "Other" no longer exists on the menu |
| `More Options` | Rewrite | dead end |
| `EduSMS Interest` | Add "edusms.ai"; richer reply | row title must match |
| `App Development Interest` | Add keywords (app development, mobile app, website, web development, custom software); replace the one-liner with a real reply + buttons | it is a menu row now |
| `AioT Interest` | Point at SmartNest rather than a generic line | AIoT = SmartNest in practice |
| `Studio · Wedding Photography` | Add silence conditions: live stream, livestream, streaming, webcast, gooto | "live stream my wedding" must reach GooTo, not Studio |
| `Studio · Photography enquiry` | Same five silence conditions | same reason |

## 9. Tooling

`CUSTOMIZATIONS.md` says the previous plan files, simulators and apply script
were "kept outside the repo" — they are not on this machine and are effectively
lost. This time they go **in the repo**, under `scripts/crm-config/`, holding no
secrets (they read `.env.local`):

1. **`backup.mjs`** — writes every automation, step, tag and quick reply to
   `backups/automations-backup-<ISO>.json`. Runs first, always.
2. **`config/*.json`** — the desired state as data: the menu, each automation,
   its keywords, silence conditions, tags and steps. Reviewable as a diff.
3. **`simulate.mjs`** — replays ~120 sample messages plus every row and button
   tap, under four tag states (no tags / Studio Customer / Studio Owner /
   SmartNest), applying the engine's real matching and `pickByKeywordPriority`,
   and prints which automation wins. **This is the gate**: no write until the
   simulation is clean, especially for the known collisions — "quote", "wedding
   live stream", "corporate event", "product launch".
4. **`apply.mjs`** — idempotent upsert. `--dry-run` is the default and prints
   the diff; `--confirm` writes, and only after a fresh backup.

## 10. Order of work

1. Backup + simulator + current-state snapshot — no writes.
2. 8 new tags: New / Follow-up / Done **GooTo**, New / Follow-up / Done
   **QE Bill**, **GooTo Agency**, **GooTo Family**. (26 → 34.)
3. GooTo branch, then QE Bill branch, then My Pg Hub / RollCast — each
   simulated, each applied on its own, each verified from a real WhatsApp
   handset before the next.
4. The existing-automation edits in §8 — the collision-sensitive ones.
5. The new greeting **last**, so the menu never points at a branch that isn't
   live yet.
6. Update `CUSTOMIZATIONS.md` section 5 and add a CHANGELOG entry.

Every write needs your explicit go-ahead, and I'll show the diff first.

## 11. Still needs your answer

1. **QE Bill "is it really free — what's the catch?"** — approved wording. It's
   ad-funded; is any paid tier coming that the reply must not contradict?
2. **A support email or phone for QE Bill**, if there is one.
3. **GooTo contacts** — may the CRM hand out `support@gooto.live` and
   +91 81799 78297, or keep everything inside the WhatsApp chat?
4. **Telugu** — there's a Telugu quick reply with no automation behind it. In
   scope now, or a later phase?
5. **Tags for My Pg Hub and RollCast** — reuse `New SVBTL`, or give each its own?
6. **Assignment** — should GooTo or QE Bill chats auto-assign to an agent, or
   stay unassigned like everything else today?

None of these block starting on §10 steps 1–2.

## 12. Risks

- **Keyword collisions** are the real risk, not the copy. "quote", "quotation",
  "wedding", "corporate event", "product launch" and "leads" are already
  contested between Studio, SmartNest, Marketing and now QE Bill and GooTo. The
  simulator exists for this; the 2026-10-31 narrowing in `CUSTOMIZATIONS.md`
  records what happened last time it wasn't caught.
- **The menu promises nine branches.** If any is not live when the greeting
  changes, a customer taps a row and gets silence — hence the greeting last.
- **No staging.** There is one live Supabase project. Backups and `--dry-run`
  are the only safety net; a verification handset is worth having.
