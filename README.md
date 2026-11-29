# A Little Corner for Jie Ning

A small, mobile-friendly invitation and a place to keep real little memories.

The page runs directly on GitHub Pages, with no build step. It keeps drafts in the visitor's browser. Replies are sent only after an explicit send action; they are never committed to the repository or displayed publicly.

## Files

- `index.html`: page content, the personal note and the different paths.
- `corner.css`: responsive visual design and reduced-motion support.
- `corner.js`: calendar, choices, drafts, summaries and delivery.
- `corner-config.js`: the public Formspree endpoint, date range, provisional travel block and memory cards.

## Connect Formspree

1. Create a Formspree account and verify the intended notification email.
2. Create a form and select that verified address as its target email.
3. Copy the form endpoint from its Integration tab. It looks like `https://formspree.io/f/FORM_ID`.
4. Set `formEndpoint` in `corner-config.js` to that endpoint. Do not add a password or private API key.
5. Submit an explicitly labelled test. Confirm both the Formspree dashboard record and the notification email before relying on delivery.

With an empty or invalid endpoint, the page deliberately uses a copy-to-chat button. Copying is never reported as an email submission. Successful API acceptance is reported as submitted, not as read or delivered to the recipient's inbox.

## Add a real memory

Append another object to `memories` in `corner-config.js`, using the same fields as the first card. Only add memories intended for the public page. Cards appear beside the invitation on desktop and below it on phones. Drafts and Formspree replies are not memory-card data.

## Date rules

Dates run through 31 December 2026. Weekdays offer evening times. The 12–17 December travel block is provisional; later dates explicitly require checking availability. On 6 December the 4–6 pm class is protected. Update the configuration and slot rules if plans change.

## Checks

Run `node --test tests/corner.test.cjs` for calendar boundaries, Malaysian time, draft recovery, separate date/time pairs, route-specific submissions and delivery error handling. Run `node --check corner.js` for syntax.
