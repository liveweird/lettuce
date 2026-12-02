import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { renderAppAt } from "./test/render";
import { APP_VERSION } from "./changelog/version";
import { jsonResponse } from "./test/http";
import { currentFixture, historyFixture } from "./test/telemetryFixtures";

// The guided tour mounts react-joyride (which measures DOM rects) in the authenticated shell;
// stub it out here so these shell tests don't exercise its layout engine under happy-dom.
vi.mock("react-joyride", () => ({
  Joyride: () => null,
  STATUS: {},
}));

// The telemetry panel's lazy chart chunk draws with recharts, which has no layout under happy-dom.
vi.mock("@mantine/charts", () => ({ LineChart: () => <div data-testid="line-chart" /> }));

const TOKEN_KEY = "lettuce.auth.token";
const USER_ID_KEY = "lettuce.auth.userId";

// The shell on the app's own data router (v3.6.0) — see `renderAppAt`.
const renderApp = renderAppAt;

describe("App shell", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_ID_KEY);
  });

  describe("when authenticated", () => {
    beforeEach(() => {
      localStorage.setItem(TOKEN_KEY, "fake-token");
    });

    test("renders the brand and the dashboard at /", async () => {
      renderApp("/");
      expect(
        await screen.findByRole("heading", { level: 1, name: "Dashboard" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Lettuce")).toBeInTheDocument();
    });

    test("an unmatched URL renders the not-found page inside the shell", async () => {
      renderApp("/definitely/not-a-page");
      expect(
        await screen.findByRole("heading", { level: 1, name: "Page not found" }),
      ).toBeInTheDocument();
      // The Shell mounted around it — before v2.22.0 an unmatched URL rendered nothing at all.
      expect(screen.getByText("Lettuce")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/");
    });

    test("navigating via the navbar swaps the main content", async () => {
      const user = userEvent.setup();
      renderApp("/");
      // Users now lives under the collapsible "Config" group — expand it first.
      await user.click(await screen.findByText("Config"));
      await user.click(await screen.findByRole("link", { name: /^users$/i }));
      expect(
        await screen.findByRole("heading", { level: 1, name: "Users" }),
      ).toBeInTheDocument();
    });

    test("auto-expands the Config group when on one of its routes", async () => {
      // Landing on a Config child route (e.g. the tour navigating in) expands the group without a
      // manual click, so its sibling links are visible.
      renderApp("/users");
      expect(await screen.findByRole("link", { name: /^teams$/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /^feedback templates$/i })).toBeInTheDocument();
    });

    test("Review periods is a Config leaf for everyone; Alerts stays admin-only", async () => {
      // No roles in localStorage = a regular user (the Dictionaries-group precedent).
      const user = userEvent.setup();
      renderApp("/");
      await user.click(await screen.findByText("Config"));
      expect(screen.getByRole("link", { name: /^review periods$/i })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^alerts$/i })).toBeNull();
    });

    test("Days off is a top-level nav leaf and Public holidays a Config leaf for everyone", async () => {
      const user = userEvent.setup();
      renderApp("/");
      expect(await screen.findByRole("link", { name: /^days off$/i })).toHaveAttribute(
        "href",
        "/days-off",
      );
      await user.click(await screen.findByText("Config"));
      expect(screen.getByRole("link", { name: /^public holidays$/i })).toHaveAttribute(
        "href",
        "/public-holidays",
      );
      // The paid pool kinds registry (v3.2.0) — the same everyone-reads posture.
      expect(screen.getByRole("link", { name: /^paid-leave pools$/i })).toHaveAttribute(
        "href",
        "/days-off-pools",
      );
    });

    test("the Shared leaf sits in My work for everyone — even with every feature disabled — and opens /shares (v4.8.0)", async () => {
      localStorage.setItem(
        "lettuce.auth.disabledFeatures",
        JSON.stringify(["FEEDBACKS", "ONE_ON_ONES", "GOALS", "IMPACT_LOG", "DAYS_OFF"]),
      );
      try {
        const user = userEvent.setup();
        renderApp("/");
        const myWork = await screen.findByRole("group", { name: "My work" });
        const shared = within(myWork).getByRole("link", { name: /^shared$/i });
        expect(shared).toHaveAttribute("href", "/shares");
        expect(shared).toHaveAttribute("data-tour", "nav-shares");
        await user.click(shared);
        expect(await screen.findByRole("heading", { level: 1, name: "Shared" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Shared with me" })).toBeInTheDocument();
        expect(screen.getByRole("tab", { name: "Shared by me" })).toBeInTheDocument();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("the My activity leaf sits in My work for everyone — even with every feature disabled — and opens /activity (v4.9.0)", async () => {
      // The page is the caller's own log, keyed on the stored user id.
      localStorage.setItem(USER_ID_KEY, "7");
      localStorage.setItem(
        "lettuce.auth.disabledFeatures",
        JSON.stringify(["FEEDBACKS", "ONE_ON_ONES", "GOALS", "IMPACT_LOG", "DAYS_OFF"]),
      );
      try {
        const user = userEvent.setup();
        renderApp("/");
        const myWork = await screen.findByRole("group", { name: "My work" });
        const activity = within(myWork).getByRole("link", { name: /^my activity$/i });
        expect(activity).toHaveAttribute("href", "/activity");
        expect(activity).toHaveAttribute("data-tour", "nav-activity");
        await user.click(activity);
        expect(await screen.findByRole("heading", { level: 1, name: "My activity" })).toBeInTheDocument();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("the mass-share page is a routed screen, reached from the team view and not a nav leaf (v4.10.0)", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      renderApp("/performance-reviews/mass-share?periodId=5");
      expect(await screen.findByRole("heading", { level: 1, name: "Share performance reviews" })).toBeInTheDocument();
      // No nav leaf of its own.
      expect(screen.queryByRole("link", { name: /share reviews|share performance reviews/i })).toBeNull();
    });

    test("the days-off calendars mass-share page is a routed screen too, and not a nav leaf (v4.11.0)", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      renderApp("/days-off/mass-share");
      expect(await screen.findByRole("heading", { level: 1, name: "Share days-off calendars" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /share (days-off )?calendars/i })).toBeNull();
    });

    test("the calendars mass-share page honours the DAYS_OFF page guard (sent to the dashboard)", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["DAYS_OFF"]));
      try {
        renderApp("/days-off/mass-share");
        expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Share days-off calendars" })).toBeNull();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("a malformed mass-share link falls back to the team's performance tab", async () => {
      renderApp("/performance-reviews/mass-share");
      expect(await screen.findByRole("heading", { level: 1, name: "Performance" })).toBeInTheDocument();
    });

    test("an admin's Config group additionally lists Alerts", async () => {
      localStorage.setItem("lettuce.auth.roles", JSON.stringify(["ADMIN"]));
      try {
        const user = userEvent.setup();
        renderApp("/");
        await user.click(await screen.findByText("Config"));
        expect(screen.getByRole("link", { name: /^review periods$/i })).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /^alerts$/i })).toBeInTheDocument();
      } finally {
        localStorage.removeItem("lettuce.auth.roles");
      }
    });

    test("a disabled GOALS feature drops the Goals nav leaf; other leaves stay", async () => {
      localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["GOALS"]));
      try {
        renderApp("/");
        expect(await screen.findByRole("link", { name: /^feedback$/i })).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /^days off$/i })).toBeInTheDocument();
        // The Impact log leaf (v2.36.0) rides its own flag — untouched by GOALS.
        expect(screen.getByRole("link", { name: /^impact log$/i })).toHaveAttribute(
          "href",
          "/impact-log",
        );
        expect(screen.queryByRole("link", { name: /^goals$/i })).toBeNull();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("the Succession plans nav leaf is manager-only (async gate) and rides its feature flag", async () => {
      // The bare fetch stub answers nothing, so the managed-teams probe never resolves to a
      // manager — the leaf must stay absent.
      renderApp("/");
      expect(await screen.findByRole("link", { name: /^feedback$/i })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^succession plans$/i })).toBeNull();
      cleanup();

      // A manager (the /teams?managerId probe answers total > 0) gets the leaf…
      localStorage.setItem(USER_ID_KEY, "7");
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) => {
          if (String(url).startsWith("/api/v1/teams?")) {
            return Promise.resolve(
              new Response(JSON.stringify({ items: [], page: 1, pageSize: 1, total: 1 }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              }),
            );
          }
          return new Promise<Response>(() => {});
        }),
      );
      renderApp("/");
      expect(await screen.findByRole("link", { name: /^succession plans$/i })).toHaveAttribute(
        "href",
        "/succession",
      );
      cleanup();

      // …unless the SUCCESSION_PLANS flag is disabled.
      localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["SUCCESSION_PLANS"]));
      try {
        renderApp("/");
        expect(await screen.findByRole("link", { name: /^feedback$/i })).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: /^succession plans$/i })).toBeNull();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("a disabled IMPACT_LOG feature drops the Impact log nav leaf", async () => {
      localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["IMPACT_LOG"]));
      try {
        renderApp("/");
        expect(await screen.findByRole("link", { name: /^goals$/i })).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: /^impact log$/i })).toBeNull();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("disabling FEEDBACKS, PERFORMANCE_REVIEWS, and DAYS_OFF hides their nav and Config leaves", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      localStorage.setItem(
        "lettuce.auth.disabledFeatures",
        JSON.stringify(["FEEDBACKS", "PERFORMANCE_REVIEWS", "DAYS_OFF"]),
      );
      try {
        const user = userEvent.setup();
        renderApp("/");
        // The surviving top-level leaves anchor the assertion…
        expect(await screen.findByRole("link", { name: /^dashboard$/i })).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /^team kpis$/i })).toBeInTheDocument();
        // …the disabled features' top-level + dynamic leaves are gone…
        expect(screen.queryByRole("link", { name: /^feedback$/i })).toBeNull();
        expect(screen.queryByRole("link", { name: /^kudos$/i })).toBeNull();
        expect(screen.queryByRole("link", { name: /^performance$/i })).toBeNull();
        expect(screen.queryByRole("link", { name: /^days off$/i })).toBeNull();
        // …and so are their Config leaves (expand the group so its siblings prove it rendered).
        await user.click(screen.getByText("Config"));
        expect(await screen.findByRole("link", { name: /^users$/i })).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: /^review periods$/i })).toBeNull();
        expect(screen.queryByRole("link", { name: /^public holidays$/i })).toBeNull();
      } finally {
        localStorage.removeItem("lettuce.auth.disabledFeatures");
      }
    });

    test("the old email-notifications URL redirects to notification preferences, id preserved", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      renderApp("/users/7/email-notifications");
      expect(
        await screen.findByRole("heading", { level: 1, name: "Notification preferences" }),
      ).toBeInTheDocument();
    });

    test("Change password lives in the account menu, not the sidebar (v4.22.1), and points at the current user's route", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      const user = userEvent.setup();
      renderApp("/");
      await screen.findByRole("group", { name: "Overview" });
      expect(screen.queryByRole("link", { name: /change password/i })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /User menu/ }));
      expect(await screen.findByRole("menuitem", { name: /change password/i })).toHaveAttribute(
        "href",
        "/users/7/change-password",
      );
    });

    test("on the change-password route the admin Users leaf (a path prefix) is not highlighted", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      const user = userEvent.setup();
      renderApp("/users/7/change-password");
      // Reveal the Users link nested under the collapsed "Config" group.
      await user.click(await screen.findByText("Config"));
      expect(screen.getByRole("link", { name: /^users$/i })).not.toHaveAttribute("aria-current");
    });

    test("the Dictionaries group lists all three dictionaries for everyone", async () => {
      // Read access is universal, so the group renders without any role in localStorage.
      const user = userEvent.setup();
      renderApp("/");
      await user.click(await screen.findByText("Dictionaries"));
      expect(await screen.findByRole("link", { name: /^career paths$/i })).toHaveAttribute(
        "href",
        "/dictionaries/career-paths",
      );
      expect(screen.getByRole("link", { name: /^career specializations$/i })).toHaveAttribute(
        "href",
        "/dictionaries/career-specializations",
      );
      expect(screen.getByRole("link", { name: /^seniority levels$/i })).toHaveAttribute(
        "href",
        "/dictionaries/seniority-levels",
      );
    });

    test("auto-expands the Dictionaries group when on one of its routes", async () => {
      renderApp("/dictionaries/seniority-levels");
      expect(await screen.findByRole("link", { name: /^career paths$/i })).toBeInTheDocument();
    });

    test("the Config group toggle is a keyboard-focusable button", async () => {
      const user = userEvent.setup();
      renderApp("/");
      const toggle = await screen.findByRole("button", { name: /config/i });
      toggle.focus();
      expect(toggle).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(await screen.findByRole("link", { name: /^users$/i })).toBeInTheDocument();
    });

    test("renders a skip-to-content link targeting the main area", async () => {
      renderApp("/");
      const skip = await screen.findByRole("link", { name: /skip to main content/i });
      expect(skip).toHaveAttribute("href", "#main-content");
      expect(document.querySelector("main#main-content")).not.toBeNull();
    });

    test("the linked version stamp is the sidebar's way to the Changelog, with the what's-new dot", async () => {
      renderApp("/");
      // No Changelog leaf since v4.22.1 — the stamp is the sidebar's only link to the route.
      expect(await screen.findByTitle("Build version")).toHaveAttribute("href", "/changelog");
      expect(screen.queryByRole("link", { name: /^changelog$/i })).not.toBeInTheDocument();
      // Nothing seen yet in this fresh storage → the dot (carrying the accessible title) shows.
      expect(screen.getByTitle("What's new")).toBeInTheDocument();
    });

    test("titles the document from the page's h1 and moves focus to the new h1 on navigation (not on first load)", async () => {
      const user = userEvent.setup();
      renderApp("/");
      const dashboard = await screen.findByRole("heading", { level: 1, name: "Dashboard" });
      await waitFor(() => expect(document.title).toBe("Dashboard · Lettuce"));
      expect(dashboard).not.toHaveFocus();
      await user.click(await screen.findByTitle("Build version"));
      const changelog = await screen.findByRole("heading", { level: 1, name: "Changelog" }, { timeout: 5000 });
      await waitFor(() => expect(changelog).toHaveFocus());
      expect(document.title).toBe("Changelog · Lettuce");
    });

    test("opening the changelog clears the what's-new dot immediately", async () => {
      const user = userEvent.setup();
      renderApp("/");
      await screen.findByTitle("What's new");
      await user.click(screen.getByTitle("Build version"));
      expect(
        // The Changelog page is lazy-loaded; under full-suite CPU load the chunk import can
        // exceed findBy's default 1s — the recurring source of this test's flakes.
        await screen.findByRole("heading", { level: 1, name: "Changelog" }, { timeout: 5000 }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.queryByTitle("What's new")).not.toBeInTheDocument(),
      );
      expect(JSON.parse(localStorage.getItem("lettuce.changelog")!)).toEqual({
        seenVersion: APP_VERSION,
      });
    });

    test("shows no dot when the current version was already seen", async () => {
      localStorage.setItem("lettuce.changelog", JSON.stringify({ seenVersion: APP_VERSION }));
      renderApp("/");
      await screen.findByTitle("Build version");
      expect(screen.queryByTitle("What's new")).not.toBeInTheDocument();
    });

    test("the navigation is grouped into labelled sections; the footer keeps only the version stamp (v4.22.1)", async () => {
      renderApp("/");
      expect(await screen.findByRole("group", { name: "Overview" })).toBeInTheDocument();
      const myWork = screen.getByRole("group", { name: "My work" });
      expect(within(myWork).getByRole("link", { name: /^feedback$/i })).toHaveAttribute("href", "/feedback");
      const team = screen.getByRole("group", { name: "Team" });
      expect(within(team).getByRole("link", { name: /^team kpis$/i })).toHaveAttribute("href", "/team-kpis");
      // Succession plans is manager-only — the probe answers nothing here, so it stays hidden.
      expect(within(team).queryByRole("link", { name: /succession/i })).not.toBeInTheDocument();
      const admin = screen.getByRole("group", { name: "Administration" });
      expect(within(admin).getByRole("button", { name: /^config$/i })).toBeInTheDocument();
      // Change password and Changelog left the sidebar (the account menu holds both); the stamp still links to the Changelog.
      expect(screen.queryByRole("link", { name: /^changelog$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /^change password$/i })).not.toBeInTheDocument();
      expect(screen.getByTitle("Build version").closest("a")).toHaveAttribute("href", "/changelog");
    });

    test("the collapsed navbar is an icon rail that keeps every link name and turns groups into menus", async () => {
      const NAV_KEY = "lettuce.viewSettings.appShell.navCollapsed";
      localStorage.setItem(NAV_KEY, "true");
      try {
        const user = userEvent.setup();
        renderApp("/");
        expect(await screen.findByRole("link", { name: /^dashboard$/i })).toHaveAttribute("href", "/");
        expect(screen.getByRole("link", { name: /^feedback$/i })).toHaveAttribute("href", "/feedback");
        // No visible section labels in rail mode, but the groups keep their accessible names.
        expect(screen.queryByText("My work")).not.toBeInTheDocument();
        expect(screen.getByRole("group", { name: "My work" })).toBeInTheDocument();
        // A group is a menu trigger; its leaves are menu items that still carry their targets.
        await user.click(screen.getByRole("button", { name: /^config$/i }));
        expect(await screen.findByRole("menuitem", { name: /^users$/i })).toHaveAttribute("href", "/users");
        // The footer keeps only the (compact) version stamp, still a link to the Changelog.
        expect(screen.queryByRole("link", { name: /^changelog$/i })).not.toBeInTheDocument();
        expect(screen.getByTitle("Build version")).toHaveTextContent(`v${APP_VERSION}`);
        expect(screen.getByTitle("Build version").closest("a")).toHaveAttribute("href", "/changelog");
      } finally {
        localStorage.removeItem(NAV_KEY);
      }
    });

    test("widening past the navbar breakpoint closes the mobile overlay so the rail returns (v3.5.2)", async () => {
      const NAV_KEY = "lettuce.viewSettings.appShell.navCollapsed";
      localStorage.setItem(NAV_KEY, "true");
      // A controllable matchMedia: the shell's `(min-width: <sm>)` query flips on demand and
      // notifies its change listeners like a real MediaQueryList.
      const originalMatchMedia = window.matchMedia;
      const listeners = new Set<(event: { matches: boolean }) => void>();
      let wide = false;
      window.matchMedia = (query: string) =>
        ({
          get matches() {
            return query.includes("min-width") ? wide : false;
          },
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: (_type: string, cb: (event: { matches: boolean }) => void) => {
            if (query.includes("min-width")) listeners.add(cb);
          },
          removeEventListener: (_type: string, cb: (event: { matches: boolean }) => void) => {
            listeners.delete(cb);
          },
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList;
      try {
        const user = userEvent.setup();
        const { container } = renderApp("/");
        await screen.findByRole("link", { name: /^dashboard$/i });
        // Collapsed desktop navbar = the icon rail (no visible section labels).
        expect(screen.queryByText("My work")).not.toBeInTheDocument();
        // The mobile Burger opens the overlay, which always shows full labels.
        const burger = container.querySelector(".mantine-Burger-root");
        expect(burger).not.toBeNull();
        await user.click(burger!);
        expect(screen.getByText("My work")).toBeInTheDocument();
        // Widening past `sm` used to leave `opened` stuck — the rail must come back.
        wide = true;
        act(() => listeners.forEach((cb) => cb({ matches: true })));
        await waitFor(() => expect(screen.queryByText("My work")).not.toBeInTheDocument());
      } finally {
        window.matchMedia = originalMatchMedia;
        localStorage.removeItem(NAV_KEY);
      }
    });

    test("the desktop navbar toggle collapses, persists, and restores across remounts", async () => {
      const NAV_KEY = "lettuce.viewSettings.appShell.navCollapsed";
      // The sidebar toggle exposes its state via data-expanded (set while the navbar shows).
      try {
        const user = userEvent.setup();
        const first = renderApp("/");
        const toggle = await screen.findByRole("button", { name: "Show or hide the navigation" });
        // Expanded by default.
        expect(toggle).toHaveAttribute("data-expanded");

        await user.click(toggle);
        expect(toggle).not.toHaveAttribute("data-expanded");
        expect(JSON.parse(localStorage.getItem(NAV_KEY) ?? "null")).toBe(true);

        // A fresh mount (reload) restores the collapsed choice.
        first.unmount();
        renderApp("/");
        const restored = await screen.findByRole("button", { name: "Show or hide the navigation" });
        expect(restored).not.toHaveAttribute("data-expanded");

        await user.click(restored);
        expect(restored).toHaveAttribute("data-expanded");
        expect(JSON.parse(localStorage.getItem(NAV_KEY) ?? "null")).toBe(false);
      } finally {
        // The suite's afterEach only clears the auth keys — don't leak the collapse.
        localStorage.removeItem(NAV_KEY);
      }
    });

    test("the header's right side is the search trigger, the bell and the account menu - no language, theme or tour-replay controls (v4.22.0)", async () => {
      renderApp("/");
      const header = await screen.findByRole("banner");
      const group = within(header).getByRole("button", { name: /User menu/ }).closest(".mantine-Group-root");
      expect(group).not.toBeNull();
      const names = within(group as HTMLElement)
        .getAllByRole("button", { hidden: true })
        .map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");
      expect(names).toEqual([
        expect.stringMatching(/^Search or jump to a page/),
        "Search",
        expect.stringMatching(/^Notifications/),
        expect.stringMatching(/User menu/),
      ]);
      for (const gone of ["Language", "Toggle color scheme", "Replay the tour"]) {
        expect(within(header).queryByRole("button", { name: gone })).not.toBeInTheDocument();
      }
    });

    test("the user menu holds the language, theme, Change password, Replay the tour, Changelog and Logout", async () => {
      const user = userEvent.setup();
      renderApp("/");
      await user.click(await screen.findByRole("button", { name: /User menu/ }));
      expect(await screen.findByRole("menuitem", { name: "English" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Dark" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Replay the tour" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: /^Changelog/ })).toHaveAttribute("href", "/changelog");
      expect(screen.getByRole("menuitem", { name: "Logout" })).toBeInTheDocument();
    });

    test("the user menu holds Change password and Logout", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      const user = userEvent.setup();
      renderApp("/");
      // The trigger renders even before (or without) the profile query resolving,
      // so signing out never depends on GET /users/{id} succeeding.
      await user.click(await screen.findByRole("button", { name: "User menu" }));
      const changePassword = await screen.findByRole("menuitem", { name: /change password/i });
      expect(changePassword).toHaveAttribute("href", "/users/7/change-password");
      const notificationPreferences = screen.getByRole("menuitem", {
        name: /notification preferences/i,
      });
      expect(notificationPreferences).toHaveAttribute("href", "/users/7/notification-preferences");
      // The Tutorials submenu (v4.4.0) — its contents are TutorialsSubmenu.test.tsx's.
      expect(screen.getByRole("menuitem", { name: "Tutorials" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: /logout/i })).toBeInTheDocument();
    });

    describe("logout", () => {
      function mockLogout(body: Response) {
        (globalThis.fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) =>
          Promise.resolve(
            url === "/api/v1/logout" ? body : new Response(JSON.stringify({ items: [] }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          ),
        );
      }

      async function clickLogout() {
        const user = userEvent.setup();
        renderApp("/");
        await user.click(await screen.findByRole("button", { name: /User menu/ }));
        await user.click(await screen.findByRole("menuitem", { name: "Logout" }));
      }

      test("signs out locally and returns to the sign-in page without a provider redirect", async () => {
        const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
        mockLogout(new Response(null, { status: 204 }));
        await clickLogout();
        expect(await screen.findByRole("button", { name: /^Sign in$/ })).toBeInTheDocument();
        expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
        expect(assign).not.toHaveBeenCalled();
        assign.mockRestore();
      });

      test("an SSO session goes to the sign-in page at once, then to the provider's end-session URL", async () => {
        const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
        mockLogout(Response.json({ endSessionUrl: "https://idp.example/logout" }));
        await clickLogout();
        expect(await screen.findByRole("button", { name: /^Sign in$/ })).toBeInTheDocument();
        expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
        await waitFor(() => expect(assign).toHaveBeenCalledWith("https://idp.example/logout"));
        assign.mockRestore();
      });
    });

    test("shows the signed-in user's name in the header", async () => {
      localStorage.setItem(USER_ID_KEY, "7");
      const mockFetch = globalThis.fetch as ReturnType<typeof vi.fn>;
      // Route by URL: the shell now also fetches the visible alerts, so a single
      // mockResolvedValueOnce would be consumed by whichever query fires first.
      mockFetch.mockImplementation((url: string) => {
        if (url === "/api/v1/users/7") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: 7, name: "Alice", email: "alice@example.com", roles: [] }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ items: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      });

      renderApp("/");

      expect(await screen.findByText("Alice")).toBeInTheDocument();
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/v1/users/7",
        expect.any(Object),
      );
      // The header renders the app-wide initials avatar (PersonaChip convention),
      // not a static glyph — Mantine derives "AL" from the single-word name.
      const header = screen.getByRole("banner");
      expect(header.querySelector(".mantine-Avatar-root")).not.toBeNull();
      expect(within(header).getByText("AL")).toBeInTheDocument();
    });
  });

  describe("the telemetry panel", () => {
    const PANEL_KEY = "lettuce.viewSettings.telemetry.panelOpen";
    const ROLES_KEY = "lettuce.auth.roles";

    /** Answers the telemetry reads; every other request stays pending (the shell tests' bare stub). */
    function stubTelemetry(current: unknown = currentFixture()) {
      const fetchMock = vi.fn((url: string) => {
        if (String(url).startsWith("/api/v1/telemetry/current")) return Promise.resolve(jsonResponse(200, current));
        if (String(url).startsWith("/api/v1/telemetry/history")) return Promise.resolve(jsonResponse(200, historyFixture("memory", "24h", [])));
        return new Promise<Response>(() => {});
      });
      vi.stubGlobal("fetch", fetchMock);
      return fetchMock;
    }

    beforeEach(() => {
      localStorage.setItem(TOKEN_KEY, "fake-token");
    });
    afterEach(() => {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(ROLES_KEY);
      localStorage.removeItem(PANEL_KEY);
    });

    test("an admin opens it from the user menu (it lands in an aside), and closes it with its own button, which hands focus to the page", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      stubTelemetry();
      const user = userEvent.setup();
      renderApp("/");
      await user.click(await screen.findByRole("button", { name: "User menu" }));
      const item = await screen.findByRole("menuitem", { name: "Telemetry panel" });
      expect(item).not.toHaveAttribute("aria-current");
      await user.click(item);
      const aside = await screen.findByRole("complementary", { name: "Telemetry" });
      expect(await within(aside).findByRole("button", { name: "Memory" })).toHaveAttribute("aria-expanded", "true");
      expect(localStorage.getItem(PANEL_KEY)).toBe("true");
      await user.click(within(aside).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("complementary", { name: "Telemetry" })).not.toBeInTheDocument());
      expect(localStorage.getItem(PANEL_KEY)).toBe("false");
      expect(document.getElementById("main-content")).toHaveFocus();
    });

    test("opening it from the menu moves focus to the panel's heading, and the closing menu does not take it back", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      stubTelemetry();
      const user = userEvent.setup();
      renderApp("/");
      await user.click(await screen.findByRole("button", { name: "User menu" }));
      await user.click(await screen.findByRole("menuitem", { name: "Telemetry panel" }));
      const aside = await screen.findByRole("complementary", { name: "Telemetry" });
      const heading = await within(aside).findByRole("heading", { level: 2, name: "Telemetry" });
      await waitFor(() => expect(heading).toHaveFocus());
      // Mantine's menu returns focus to its button 10 ms after closing - only when focus has not moved meanwhile.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(heading).toHaveFocus();
    });

    test("a panel restored open by a reload does not take focus from the page", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      localStorage.setItem(PANEL_KEY, "true");
      stubTelemetry();
      renderApp("/");
      const aside = await screen.findByRole("complementary", { name: "Telemetry" });
      const heading = await within(aside).findByRole("heading", { level: 2, name: "Telemetry" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(heading).not.toHaveFocus();
    });

    test("below lg the covered navbar and page are inert while the panel is open; from lg up they stay usable", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      localStorage.setItem(PANEL_KEY, "true");
      stubTelemetry();
      const wide = (query: string) => query.includes("min-width") && !query.includes("max-width");
      for (const besidePage of [false, true]) {
        const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
          (query: string) =>
            ({
              matches: besidePage ? wide(query) : false,
              media: query,
              onchange: null,
              addEventListener: () => {},
              removeEventListener: () => {},
              addListener: () => {},
              removeListener: () => {},
              dispatchEvent: () => false,
            }) as MediaQueryList,
        );
        try {
          const { unmount } = renderApp("/");
          await screen.findByRole("complementary", { name: "Telemetry" });
          const main = document.getElementById("main-content");
          const navbar = document.querySelector(".mantine-AppShell-navbar");
          expect(main?.hasAttribute("inert")).toBe(!besidePage);
          expect(navbar?.hasAttribute("inert")).toBe(!besidePage);
          unmount();
        } finally {
          matchMedia.mockRestore();
        }
      }
    });

    test("closed by default: an admin who never opened it has no aside and nothing is requested", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      const fetchMock = stubTelemetry();
      renderApp("/");
      await screen.findByRole("heading", { level: 1, name: "Dashboard" });
      expect(screen.queryByRole("complementary", { name: "Telemetry" })).not.toBeInTheDocument();
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/telemetry/"))).toBe(false);
    });

    test("a stored open flag never shows it to a regular user, and nothing is requested", async () => {
      localStorage.setItem(PANEL_KEY, "true");
      const fetchMock = stubTelemetry();
      renderApp("/");
      await screen.findByRole("heading", { level: 1, name: "Dashboard" });
      expect(screen.queryByRole("complementary", { name: "Telemetry" })).not.toBeInTheDocument();
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/telemetry/"))).toBe(false);
      // A regular user's user menu has no item for it either.
      await userEvent.setup().click(screen.getByRole("button", { name: "User menu" }));
      await screen.findByRole("menuitem", { name: /Change password/ });
      expect(screen.queryByRole("menuitem", { name: "Telemetry panel" })).not.toBeInTheDocument();
    });

    test("an admin with the flag stored finds it open after a reload, and the menu item says it is on", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      localStorage.setItem(PANEL_KEY, "true");
      stubTelemetry();
      const user = userEvent.setup();
      renderApp("/");
      expect(await screen.findByRole("complementary", { name: "Telemetry" })).toBeInTheDocument();
      await user.click(await screen.findByRole("button", { name: "User menu" }));
      expect(await screen.findByRole("menuitem", { name: "Telemetry panel" })).toHaveAttribute("aria-current", "true");
    });

    test("a render crash inside the panel keeps the page and offers Close panel, which clears the stored flag", async () => {
      localStorage.setItem(ROLES_KEY, JSON.stringify(["ADMIN"]));
      localStorage.setItem(PANEL_KEY, "true");
      // A malformed answer (no processes) crashes the panel's render.
      stubTelemetry({ generatedAt: 1 });
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const user = userEvent.setup();
      try {
        renderApp("/");
        const aside = await screen.findByRole("complementary", { name: "Telemetry" });
        expect(await within(aside).findByText("The telemetry panel stopped working")).toBeInTheDocument();
        // The shell around it survives.
        expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
        await user.click(within(aside).getByRole("button", { name: "Close panel" }));
        await waitFor(() => expect(screen.queryByRole("complementary", { name: "Telemetry" })).not.toBeInTheDocument());
        expect(localStorage.getItem(PANEL_KEY)).toBe("false");
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  describe("when not authenticated", () => {
    test("redirects from / to the login screen", async () => {
      renderApp("/");
      expect(
        await screen.findByRole("heading", { level: 1, name: /sign in/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Users in my teams" }),
      ).not.toBeInTheDocument();
    });

    test("redirects from a protected route to the login screen", async () => {
      renderApp("/teams");
      expect(
        await screen.findByRole("heading", { level: 1, name: /sign in/i }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { level: 1, name: "Teams" }),
      ).not.toBeInTheDocument();
    });
  });
});
