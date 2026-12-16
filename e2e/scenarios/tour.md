# Guided tour — the two audience walks

- **Spec**: [tests/tour.spec.ts](../tests/tour.spec.ts)
- **Actors**: Manager AAA (a manager who is not an admin), Administrator (an admin who manages
  no team) — seed accounts
- **Owns** (exclusive server-side state): nothing — read-only. The suite's tour-seen stub suppresses
  auto-start; walking the quick tour mutates no server state.

## Scenario: the guided tour walks all 21 manager steps in the documented order

1. Manager AAA signs in and collapses the alert banner so it cannot cover the header.
2. They open the account menu, choose Tutorials, start Quick app tour, and click Next until Done.
   - *Expected*: exactly 21 steps: welcome; one stop per visible left-navigation leaf or group in
     order (Dashboard through Dictionaries, including manager-only Succession plans); then the
     contextual-help icon, Search, Notifications, and the account menu.
   - *Expected*: every documented landmark appears strictly after the previous one. The contextual
     help step explains that the full library is in the account menu.
3. The tour finishes.
   - *Expected*: the walk never left the Dashboard; the URL is unchanged.

## Scenario: the guided tour walks the 20 admin steps without the manager-only Succession stop

1. The administrator signs in and collapses the alert banner.
2. The test checks whether this account currently manages a team, using the same signal as the app.
   - *Reason*: a shared development database may contain a manually created team managed by the
     administrator, which legitimately makes the manager-only Succession stop appear.
3. They open Tutorials from the account menu and walk Quick app tour to Done.
   - *Expected*: 20 steps when the administrator manages no team, or 21 when they do. The landmark
     order matches the manager walk with Succession plans omitted when its gate is false.
4. The tour finishes.
   - *Expected*: the walk never left the Dashboard; the URL is unchanged.
