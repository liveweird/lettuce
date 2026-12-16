# Contextual help and the Tutorials library

- **Spec**: [tests/tutorials-menu.spec.ts](../tests/tutorials-menu.spec.ts)
- **Actors**: AAA One (a non-manager), Manager AAA (a manager) — seed accounts
- **Owns** (exclusive server-side state): nothing — read-only. Contextual help only navigates and
  spotlights, so the oracle is that no API write occurs while it runs. Safe under parallel workers.
- **Since**: v4.4.0 (tutorial library)

## Scenario: a team member launches the goals tutorial from the account library and it returns to Goals

1. AAA One signs in and opens the Dashboard.
   - *Expected*: the header help button is named "Help with Dashboard" and starts contextual help;
     it is not the library trigger.
2. They open their account menu and choose Tutorials.
   - *Expected*: a dialog named "Tutorials" offers Quick app tour, the existing eight
     "How … works" feature tutorials, and contextual guides including "Help with Shared" and
     "Help with My activity". Manager-only Succession plans and admin-only Feature flags are absent.
3. They choose "How goals work" and walk all six non-manager steps.
   - *Expected*: Goals opens on My goals; Done leaves them there, returns focus to the account-menu
     trigger, and no API write was made.

## Scenario: a manager's account library includes succession plans and launches it from Kudos

1. Manager AAA opens Kudos.
   - *Expected*: the contextual header button is named "The kudos wall".
2. They open Tutorials from the account menu.
   - *Expected*: the existing feature labels remain unchanged and "How succession plans work" is
     present because this caller manages a team.
3. They launch Succession plans and press Abandon on its first step.
   - *Expected*: Succession plans opens on My plans, focus returns to the account-menu trigger, and
     no API write was made.

## Scenario: a feature hub starts its walkthrough directly while a nested route opens contextual help

1. Manager AAA opens Goals and activates "How goals work" in the header.
   - *Expected*: the 12-step manager walkthrough starts immediately; no Tutorials dialog opens.
2. They press Abandon.
   - *Expected*: they remain on Goals and focus returns to the same header control.
3. They open New goal and activate "Define a goal" in the header.
   - *Expected*: a contextual dialog titled "Define a goal" explains the form; no Joyride step is
     running. Closing it restores focus and the whole scenario makes no API write.

## Scenario: Shared and My activity run their contextual walkthroughs in place without opening the library

1. AAA One opens Shared and activates "Help with Shared".
   - *Expected*: a three-step walkthrough starts without the library. It explains read-only access,
     then switches to Shared with me and Shared by me while spotlighting the corresponding tabs.
2. They finish the walkthrough.
   - *Expected*: Shared returns to its canonical URL and focus returns to its header help button.
3. They open My activity and activate "Help with My activity".
   - *Expected*: a two-step walkthrough explains the actor-only chronological trail, then
     spotlights its area/date/order controls. Done remains on My activity and restores focus.
4. The two walks finish.
   - *Expected*: neither opened the Tutorials library or issued an API write.

## Scenario: the account Tutorials dialog fits a narrow viewport, traps keyboard focus, and restores it

1. AAA One opens Goals in a 320 by 640 px viewport, opens the account menu, and chooses Tutorials.
   - *Expected*: the dialog fits fully inside the viewport.
2. They press Tab.
   - *Expected*: keyboard focus remains within the modal dialog.
3. They press Escape.
   - *Expected*: the dialog closes and focus returns to the account-menu trigger.
