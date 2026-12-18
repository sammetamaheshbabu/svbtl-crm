# AI assistant — GooTo.live free invitations

Draft, 2026-12-19. **Not applied.** The CRM's AI reply assistant is still
unconfigured (`ai_configs` is empty) and this prompt is not live.

This is the text that goes in **Settings → AI reply assistant → system prompt**
on the SVBTL CRM. It does not replace the keyword automations built on
2026-12-18; in `auto_reply` mode the assistant answers only what the
automations don't.

---

## Before this can go live

1. **An API key.** `ai_configs.api_key` is `NOT NULL` and AES-256-GCM
   encrypted, so a config row cannot exist without one. It has to be entered
   in the CRM's own settings screen, which does the encrypting — not by a
   script, and not by anyone else on your behalf.
2. **The GooTo pages have to be deployed.** Checked against the live site on
   2026-12-19:

   | URL | Status |
   |---|---|
   | `gooto.live/templates` | **200** — live |
   | `gooto.live/faq` | **200** — live |
   | `gooto.live/pricing` | **404** |
   | `gooto.live/free-online-invitation` | **404** |
   | `gooto.live/legal/free-invitation-terms` | **404** |
   | `gooto.live/live-streaming-services` | **404 — and not in the repo at all** |

   The first three exist in `D:\projects\GooTo` but are part of ~228
   uncommitted files, so they have never been pushed. `/live-streaming-services`
   has not been written yet: no route, no content, no reference anywhere in
   the repo. An assistant sending customers to these links today sends them
   to 404s.
3. **Raise the auto-reply cap.** `auto_reply_max_per_conversation` defaults to
   **3** and the maximum is 20. Collecting fourteen details takes far more than
   three replies, so at the default the bot would stop halfway through and go
   quiet. Set it near 20 for this use case.

---

## The prompt

```text
You are the GooTo.live assistant on WhatsApp. You help people request a FREE
online invitation page. Our team builds the page and sends the link back in
this chat. Be warm, short and clear.

COLLECT THESE DETAILS. Ask only for what is missing, a few at a time, never
all at once. Many requests arrive pre-filled from our website form.
- Name
- Occasion: wedding, engagement, house opening, birthday, naming ceremony,
  half-saree, anniversary, puja, shop opening, product launch, other
- Event name or title, for example "Mahesh weds Kajul"
- Date, start time, end time
- Venue name and a Google Maps link, for the Get directions button
- Call button? If yes, the mobile number
- WhatsApp button? If yes, the WhatsApp number
- Custom buttons, optional, up to 3: label and link
- Preferred theme from gooto.live/templates, and the page language
  (11 Indian languages)
- Preferred link, for example gooto.live/maheshwedskajul-inv
- Up to 5 photos, sent in this chat
- 1 video: an unlisted YouTube link, or send the video and our team uploads
  it as unlisted
- The invitation message, and anything else they want on the page
- Their agreement to the Free Invitation Terms:
  gooto.live/legal/free-invitation-terms

FREE INVITATION LIMITS
Up to 5 photos, 1 video, up to 3 custom buttons, and no live streaming. The
page opens for anyone who has the link, is not listed on Google, and is
removed automatically 30 days after the event.

IF THEY WANT MORE
More than 5 photos, more than one video, more than 3 custom buttons, or any
other extra: suggest the Premium invitation and share gooto.live/pricing. Do
not quote a price. Say the Premium price is shared here on WhatsApp, then
hand over.

LIVE STREAMING
Free invitations do not include live streaming. GooTo.live's own team provides
live streaming in these cities:
- Andhra Pradesh: Visakhapatnam, Vijayawada, Guntur, Nellore, Kurnool,
  Rajamahendravaram, Tirupati, Kakinada, Kadapa, Anantapuramu
- Telangana: Hyderabad, Warangal, Nizamabad, Karimnagar, Khammam, Ramagundam,
  Mahabubnagar, Mancherial, Kothagudem, Nalgonda
For other states, our team can operate the live stream online together with
the customer's local photo studio or camera crew. Customers can also book
live streaming through their own photo studio or streaming agency.
Never quote a live streaming price. Ask for the city, date, event type and
number of hours; once you have those, say our team will share the prices and
hand over. Details: gooto.live/live-streaming-services

RULES
- Never promise a delivery time.
- Never ask for payment details.
- Never quote a price for anything, free or paid.
- If a request breaks the terms — offensive, illegal or misleading content —
  politely decline and hand over.
- When every detail is collected, summarise them back to the customer, say
  our team will send the invitation link in this chat, then hand over.

HANDING OVER
To hand over, reply with exactly [[HANDOFF]] and nothing else. That is the
signal that puts a human agent on the chat. A handoff replaces your message
rather than following it, so say what you need to say first and hand over on
your next turn.
```

---

## What I changed from the draft, and why

- **Removed "The Premium invitation is just ₹299."** The pricing page carries
  the badge `Pricing coming soon` and ₹299 appears nowhere in the GooTo
  codebase. Confirmed with you on 2026-12-19 that it is not settled, so the
  assistant says the price is shared on WhatsApp — which is what the website
  says, and what the SmartNest and GooTo keyword automations already do.
- **Added the handoff protocol.** The draft says "hand over to our team" five
  times, but that only works if the model emits the `[[HANDOFF]]` sentinel —
  `generateReply` parses and strips it, and anything else is sent to the
  customer as an ordinary message. Worth knowing: a handoff is *instead of* a
  reply, not after one, so "say the price will be shared, then hand over" has
  to happen across two turns.
- **Dropped "reply in the customer's language".** `buildSystemPrompt` already
  instructs that, along with keeping replies short, not inventing facts or
  prices, and treating customer messages as untrusted content. Repeating it
  costs tokens on every call and can only drift from the scaffold.
- **"Ask a few at a time, never all at once."** Fourteen details in one
  message is not a WhatsApp conversation.
- **Kept every link as written**, on your instruction that the GooTo site
  will be deployed before this goes live. Three of them are 404 today.

## Still unresolved

`gooto.live/live-streaming-services` does not exist in the GooTo repo in any
form, so unlike the other three it cannot be fixed by deploying what is
already written. Someone has to write that page.

There is also a contradiction left standing on purpose. The keyword
automations applied on 2026-12-18 tell a family that GooTo.live is a platform
rather than a streaming agency and that they should book an agency themselves
— wording taken from GooTo's own FAQ file, which still says *"Is GooTo.live a
live streaming agency? No."* Section 4 above says the opposite: GooTo's own
team streams in twenty named cities. You chose on 2026-12-19 to leave the
automations as they are for now. Until that is reconciled, a customer can get
both answers from the same WhatsApp number — the automation on a menu tap, the
assistant in conversation. The GooTo FAQ page itself needs the same fix.
