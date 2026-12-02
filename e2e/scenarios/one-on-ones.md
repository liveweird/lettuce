# 1:1 meetings — documenting, carry-over, and the subordinate's view

- **Spec**: [tests/one-on-ones.spec.ts](../tests/one-on-ones.spec.ts)
- **Actors**: Manager AAA (the meeting author), AAA Three (the direct report — the least-used
  seeded pair)
- **Owns** (exclusive server-side state): the 1:1 meetings it creates between Manager AAA and
  AAA Three — unique-worded entries, and every scenario deletes the meetings it creates; seeded
  accounts are never mutated

## Scenario: a manager documents a 1:1 (points, decisions, action items), views it, and deletes it

1. Manager AAA signs in and starts a new meeting ("New 1:1") with team member AAA Three, dated
   today.
   - *Expected*: creating lands directly on the meeting's edit screen.
2. On the edit screen they document the meeting: add one discussed point, one decision, and one
   action item (each unique-worded — the shared database is never reset; the action item goes into
   the last entry slot, since carry-over from earlier runs may already occupy leading positions),
   then Save.
3. They open the meeting's read-only view.
   - *Expected*: the point, the decision, and the action item are all shown, and the action items
     are laid out as a real table at this desktop width — not as the stacked one-card-per-item
     layout the responsive table falls back to on a phone. (A stacked row still holds every cell,
     so only a measurement distinguishes the two.)
4. They open the 1:1 list's managed tab.
   - *Expected*: the meeting is listed with an edit link.
5. They delete the meeting from its edit screen, confirming "Delete this 1:1 meeting?".
   - *Expected*: the meeting no longer appears anywhere on the managed tab.

## Scenario: open action items carry over to the next 1:1 and the subordinate is notified

1. Manager AAA signs in and documents a first meeting with AAA Three containing one unresolved
   action item.
2. They create a second meeting with the same person.
   - *Expected*: the open item is carried over automatically at creation — the edit screen shows a
     "Carried over" badge, and the second meeting's read-only view contains the item's text.
3. With both meetings still live, the manager opens the 1:1 list's managed tab and turns on the
   "Latest 1:1 only" filter.
   - *Expected*: before the filter, both meetings are listed; after it, only the second (newest)
     one is.
4. The manager signs out; AAA Three signs in and opens the notification bell.
   - *Expected*: a notification that Manager AAA documented a 1:1 meeting with them.
5. AAA Three opens their own 1:1 list.
   - *Expected*: the meeting is there with a **view** link only — no edit affordance for the
     subordinate — and its read-only view shows the carried-over action item.
6. Cleanup: the subordinate signs out; Manager AAA signs back in and deletes both meetings.
   - *Expected*: neither meeting remains on the managed tab.

## Scenario: the edit screen's New 1:1 button saves in-progress notes and starts a fresh meeting with the same person

1. Manager AAA signs in and documents a first meeting with AAA Three, then adds one more
   unique-worded discussed point WITHOUT saving.
2. They click the edit screen's "New 1:1" button.
   - *Expected*: because the form is dirty, a "Save changes before starting a new 1:1?" prompt
     opens instead of navigating immediately.
3. They choose "Save and continue".
   - *Expected*: the unsaved point is saved (a PUT to the first meeting), and the browser lands on
     the create screen for a new meeting — with AAA Three already locked in as a chip (no team
     member picker, since the person came from the button, not a fresh pick).
4. They pick today's date and create the new meeting.
   - *Expected*: creating lands on the new meeting's own edit screen.
5. They check the managed tab and the first meeting's view (it is no longer the pair's latest
   meeting, so it is read-only now).
   - *Expected*: the new meeting is listed, and the first meeting's view shows the point that
     "Save and continue" saved.
6. Cleanup: the manager deletes both meetings.
   - *Expected*: neither meeting remains on the managed tab.

## Scenario: a manager finds an open action item on the Open action items tab, resolves it in the editor, and it drops off the list

1. Manager AAA signs in and documents a meeting with AAA Three containing one unresolved,
   unique-worded action item (the last entry slot, since carry-over from earlier runs may already
   occupy leading positions).
2. They sign out; AAA Three — who leads no team — signs in and opens the 1:1 hub's "Open action
   items" tab (everyone's since v4.24.0), narrowing it with the "With" filter to "Manager AAA".
   - *Expected*: no "Meetings" side picker is offered (a non-manager only has the report's side),
     and the item's row is listed.
   - *Expected*: the row's "Open the 1:1 with Manager AAA" action lands on the meeting's read-only
     view, not the editor. AAA Three signs out and Manager AAA signs back in.
3. They open the 1:1 hub's "Open action items" tab and narrow it with the "With" person-name
   filter, typing "AAA Three" — the filter keeps the row on page 1 however many open items the
   shared database's other pairs hold.
   - *Expected*: the tab is selected and the item's row is listed.
4. They click the row's "Open the 1:1 with AAA Three" action.
   - *Expected*: the browser lands on that meeting's edit screen (it is the pair's latest meeting).
5. They tick the item "Resolved" and Save.
   - *Expected*: the save returns them to the Open action items tab (the row carried the tab as
     its return target), the tab's refreshed list no longer contains the item, and the item's text
     is not on the page.
6. Cleanup: the manager deletes the meeting from its edit screen.
   - *Expected*: the meeting no longer appears anywhere on the managed tab.
