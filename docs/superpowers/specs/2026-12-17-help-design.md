# Help: how Circle works

**Why:** someone who gets the link in a group chat should understand Circle without the organizer explaining it. A friend asked for exactly this after seeing the shared link.

**Who:** both newcomers (deciding whether to try it) and organizers (looking up a feature).

**Approaches considered**
- One page with a short tour on top and a reference below it. *Picked*: one place to maintain, works for both readers.
- A first-run tour that pops up on first launch. Dropped: gets in the way, and organizers can't come back to it.
- A help page on a separate website. Dropped: doesn't work offline and could fall out of step with the app.

**Design**
- Route `/help`, screen `src/screens/Help.tsx`, with the same header style as Notifications.
- Top: five numbered steps: create, add members, set the order, tick payments, pay out.
- Below: topics that open with a tap (`<details>`): part payments, two or shared slots, fines and organizer's cut, the Unpaid tab, reminders, automatic SMS, member links and "I've paid", swipe actions, statements/history/export, Free and Pro, where data is kept, notifications, adding Circle to the home screen.
- Entry points: a "How Circle works" row in Settings, and a link on the empty Home screen.
- Member page: a "What is this?" explainer above the footer, also `<details>`, so the member page stays light.
- Offline: static text inside the app, nothing to load.

**Non-goals:** no videos or screenshots, no search, no translations yet.
