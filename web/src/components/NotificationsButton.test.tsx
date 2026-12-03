import "../test/withPolish";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { renderWithProviders, screen, waitFor, within } from "../test/render";
import NotificationsButton from "./NotificationsButton";
import { jsonResponse } from "../test/http";
import i18n from "../i18n";

const TOKEN_KEY = "lettuce.auth.token";

type FetchMock = ReturnType<typeof vi.fn>;


type Item = {
  id: number;
  recipientId: number;
  timestamp: number;
  type: string;
  params: Record<string, string>;
  link: string | null;
  wasSeen: boolean;
};

// Rendered EN (tests force en): "Feedback from Pat Provider about Sam Subject has been sent."
const UNSEEN: Item = {
  id: 1,
  recipientId: 7,
  timestamp: new Date(2026, 1, 2, 14, 30).getTime(),
  type: "FEEDBACK_SENT_TO_SUBJECT",
  params: { provider: "Pat Provider", subject: "Sam Subject" },
  link: "/feedback/5/view",
  wasSeen: false,
};
// Rendered EN: "You reached out to Dana Dev for feedback regarding Kim Coder."
const SEEN: Item = {
  id: 2,
  recipientId: 7,
  timestamp: new Date(2026, 0, 5, 9, 7).getTime(),
  type: "FEEDBACK_REQUESTED_TO_REQUESTER",
  params: { provider: "Dana Dev", subject: "Kim Coder" },
  link: "https://elsewhere.example.com/intro",
  wasSeen: true,
};

const UNSEEN_TEXT = "Feedback from Pat Provider about Sam Subject has been sent.";
const SEEN_TEXT = "You reached out to Dana Dev for feedback regarding Kim Coder.";

// Default: 1 unread for the badge; list returns both rows.
function setupMocks(mockFetch: FetchMock, list: Item[] = [UNSEEN, SEEN], unreadTotal = 1) {
  mockFetch.mockImplementation((url: string, init?: RequestInit) => {
    const u = String(url);
    const method = init?.method ?? "GET";
    if (method === "POST" && /\/api\/v1\/notifications\/\d+\/(seen|unseen)$/.test(u)) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (u.startsWith("/api/v1/notifications") && u.includes("wasSeen=false")) {
      return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: unreadTotal }));
    }
    if (u.startsWith("/api/v1/notifications")) {
      return Promise.resolve(jsonResponse(200, { items: list, page: 1, pageSize: 50, total: list.length }));
    }
    return Promise.resolve(jsonResponse(404, {}));
  });
}

function LocationProbe() {
  const l = useLocation();
  return <div data-testid="path">{l.pathname + l.search + l.hash}</div>;
}

function Harness() {
  return (
    <>
      <NotificationsButton />
      <LocationProbe />
    </>
  );
}

describe("NotificationsButton", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("renders the v1.12 notification kinds: manager delivery, password change, 1:1 author", async () => {
    const rows: Item[] = [
      {
        id: 11, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "FEEDBACK_SENT_TO_MANAGER",
        params: { provider: "Pat Provider", subject: "Sam Subject" },
        link: "/feedback/9/view",
      },
      {
        id: 12, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "PASSWORD_CHANGED",
        params: { self: "admin" },
        link: null,
      },
      {
        id: 13, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "ONE_ON_ONE_CREATED_TO_MANAGER",
        params: { subordinate: "Sam Subject", date: "2026-07-12" },
        link: "/one-on-ones/3/view",
      },
    ];
    setupMocks(mockFetch, rows, 3);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(await screen.findByText("Pat Provider sent feedback about Sam Subject, who reports to you.")).toBeInTheDocument();
    expect(screen.getByText("An administrator changed your password.")).toBeInTheDocument();
    expect(screen.getByText("You documented a 1:1 meeting with Sam Subject (2026-07-12).")).toBeInTheDocument();
  });

  test("renders ACCOUNT_REACTIVATED (params {}, no link) with its own wording", async () => {
    const rows: Item[] = [
      {
        id: 31, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "ACCOUNT_REACTIVATED",
        params: {},
        link: null,
      },
    ];
    setupMocks(mockFetch, rows, 1);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(await screen.findByText("Your account was reactivated — you can sign in again.")).toBeInTheDocument();
    // Link-less like the password notice: no "open" affordance.
    expect(screen.queryByRole("button", { name: /open/i })).toBeNull();
  });

  test("renders the four goal-transition kinds with the manager's name and the goal title", async () => {
    const rows: Item[] = (
      [
        ["GOAL_ACTIVATED_TO_SUBORDINATE", 21],
        ["GOAL_DEACTIVATED_TO_SUBORDINATE", 22],
        ["GOAL_ARCHIVED_TO_SUBORDINATE", 23],
        ["GOAL_REOPENED_TO_SUBORDINATE", 24],
      ] as const
    ).map(([type, id]) => ({
      id,
      recipientId: 7,
      timestamp: Date.now(),
      wasSeen: false,
      type,
      params: { manager: "Mona Manager", title: "Raise coverage" },
      link: "/goals/5/view",
    }));
    setupMocks(mockFetch, rows, 4);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(
      await screen.findByText('Mona Manager activated the goal "Raise coverage" for you.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Mona Manager returned the goal "Raise coverage" to draft.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Mona Manager archived the goal "Raise coverage".')).toBeInTheDocument();
    expect(screen.getByText('Mona Manager reopened the goal "Raise coverage".')).toBeInTheDocument();
  });

  test("renders the two progress-update kinds, each worded for its recipient", async () => {
    const rows: Item[] = [
      {
        id: 25, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "GOAL_PROGRESS_UPDATED_TO_SUBORDINATE",
        params: { manager: "Mona Manager", title: "Raise coverage" },
        link: "/goals/5/view",
      },
      {
        id: 26, recipientId: 7, timestamp: Date.now(), wasSeen: false,
        type: "GOAL_PROGRESS_UPDATED_TO_MANAGER",
        params: { subordinate: "Sam Subject", title: "Raise coverage" },
        link: "/goals/5/view",
      },
    ];
    setupMocks(mockFetch, rows, 2);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(
      await screen.findByText('Mona Manager updated the progress of your goal "Raise coverage".'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Sam Subject updated the progress of the goal "Raise coverage".'),
    ).toBeInTheDocument();
  });

  test("renders the team-KPI data-point kinds with type-formatted values and localized dates", async () => {
    const base = {
      recipientId: 7,
      timestamp: Date.now(),
      wasSeen: false,
      link: "/team-kpis/5/view",
    };
    const rows: Item[] = [
      {
        ...base,
        id: 31,
        type: "TEAM_KPI_VALUE_RECORDED_TO_MEMBER",
        params: {
          manager: "Mona Manager", title: "Uptime", team: "Team AAA",
          kpiType: "PERCENTAGE", date: "2026-07-27", value: "72.0",
        },
      },
      {
        ...base,
        id: 32,
        type: "TEAM_KPI_VALUE_CORRECTED_TO_MEMBER",
        params: {
          manager: "Mona Manager", title: "Uptime", team: "Team AAA", kpiType: "PERCENTAGE",
          fromDate: "2026-07-27", fromValue: "72.0", toDate: "2026-07-28", toValue: "75.0",
        },
      },
      {
        ...base,
        id: 33,
        type: "TEAM_KPI_VALUE_REMOVED_TO_MEMBER",
        params: {
          manager: "Mona Manager", title: "Uptime", team: "Team AAA",
          kpiType: "NUMBER", date: "2026-07-28", value: "75.0",
        },
      },
    ];
    setupMocks(mockFetch, rows, 3);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    // PERCENTAGE values render with the % suffix, ISO dates per the viewer's locale.
    expect(
      await screen.findByText('Mona Manager recorded 72% for Jul 27, 2026 on the KPI "Uptime" of team Team AAA.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Mona Manager corrected a data point of the KPI "Uptime" of team Team AAA: 72% (Jul 27, 2026) → 75% (Jul 28, 2026).',
      ),
    ).toBeInTheDocument();
    // A NUMBER KPI's value stays a plain number.
    expect(
      screen.getByText('Mona Manager removed the value 75 (Jul 28, 2026) from the KPI "Uptime" of team Team AAA.'),
    ).toBeInTheDocument();
  });

  test("renders the performance-review kinds with locale-formatted period months", async () => {
    const base = { recipientId: 7, timestamp: Date.now(), wasSeen: false };
    const rows: Item[] = [
      {
        ...base,
        id: 41,
        type: "PERFORMANCE_REVIEW_PUBLISHED_TO_SUBORDINATE",
        link: "/performance-reviews/5/view",
        params: { manager: "Mona Manager", startMonth: "2026-01", endMonth: "2026-06" },
      },
      {
        ...base,
        id: 42,
        type: "PERFORMANCE_REVIEW_UNPUBLISHED_TO_SUBORDINATE",
        link: null,
        params: { manager: "Mona Manager", startMonth: "2026-01", endMonth: "2026-06" },
      },
    ];
    setupMocks(mockFetch, rows, 2);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(
      await screen.findByText(
        "Mona Manager published your performance review for the period January 2026 – June 2026.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Mona Manager retracted your performance review for the period January 2026 – June 2026.",
      ),
    ).toBeInTheDocument();
  });

  test("renders the days-off kinds with localized dates (v3.9.0 — no approval lifecycle)", async () => {
    const base = { recipientId: 7, timestamp: Date.now(), wasSeen: false };
    const rows: Item[] = [
      {
        // The create fan-out (v3.9.0): every team member + the team's manager, minus the actor.
        ...base,
        id: 51,
        type: "DAYS_OFF_CREATED",
        link: "/days-off?tab=team",
        params: { person: "Riley Report", startDate: "2026-08-10", endDate: "2026-08-11" },
      },
      {
        // The delete fan-out — the same recipients, worded as deleted.
        ...base,
        id: 52,
        type: "DAYS_OFF_DELETED",
        link: "/days-off?tab=team",
        params: { person: "Riley Report", startDate: "2026-08-12", endDate: "2026-08-13" },
      },
      {
        // A pre-pool allowance row (no `pool`) reads as the default pool.
        ...base,
        id: 152,
        type: "DAYS_OFF_ALLOWANCE_CHANGED",
        link: "/days-off?tab=requests",
        params: { manager: "Mona Manager", to: "30" },
      },
      {
        ...base,
        id: 55,
        type: "DAYS_OFF_CORRECTED_TO_OWNER",
        link: "/days-off?tab=requests",
        params: { manager: "Mona Manager", year: "2026", operation: "ADD", days: "4.5" },
      },
      {
        ...base,
        id: 56,
        type: "DAYS_OFF_CORRECTED_TO_OWNER",
        link: "/days-off?tab=requests",
        params: { manager: "Mona Manager", pool: "Study leave", year: "2027", operation: "SUBTRACT", days: "1" },
      },
    ];
    setupMocks(mockFetch, rows, 5);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /notifications/i }));

    expect(
      await screen.findByText("Riley Report added a day off Aug 10, 2026 – Aug 11, 2026."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Riley Report deleted a day off Aug 12, 2026 – Aug 13, 2026."),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Mona Manager set your yearly "Paid days off" allowance to 30 day(s).'),
    ).toBeInTheDocument();
    // The correction kind words ADD/SUBTRACT via i18next context (v1.43.0) and names the
    // pool (v3.2.0) — a pre-pool row without `pool` reads as the default pool.
    expect(
      screen.getByText('Mona Manager added 4.5 day(s) to your "Paid days off" budget for 2026.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Mona Manager subtracted 1 day(s) from your "Study leave" budget for 2027.'),
    ).toBeInTheDocument();
  });

  test("shows the unread count on the bell button", async () => {
    setupMocks(mockFetch, [UNSEEN, SEEN], 3);
    renderWithProviders(<NotificationsButton />);
    expect(await screen.findByRole("button", { name: /3 unread/i })).toBeInTheDocument();
  });

  test("polls the unread count and updates the badge without interaction", async () => {
    // A mutable count so a new notification can "arrive" server-side between polls.
    let unread = 2;
    mockFetch.mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith("/api/v1/notifications") && u.includes("wasSeen=false")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: unread }));
      }
      if (u.startsWith("/api/v1/notifications")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 50, total: 0 }));
      }
      return Promise.resolve(jsonResponse(404, {}));
    });

    vi.useFakeTimers();
    try {
      renderWithProviders(<NotificationsButton />);
      await vi.advanceTimersByTimeAsync(1); // flush the mount fetch
      expect(screen.getByRole("button", { name: /2 unread/i })).toBeInTheDocument();

      // No user interaction — the 30s poll picks up the newly-created notification.
      unread = 5;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(screen.getByRole("button", { name: /5 unread/i })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test("the panel opens as a dialog with a named close button (v3.3.0 Drawer)", async () => {
    setupMocks(mockFetch, [], 0);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(await screen.findByRole("button", { name: /^Notifications/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Notifications")).toBeInTheDocument();
    expect(await within(dialog).findByText("No notifications.")).toBeInTheDocument();
    // The compound Drawer.Root never read the theme's Drawer overlayProps — the dim/blur now
    // rides the DrawerOverlay theme entry (v3.5.2), so the overlay carries the blur var.
    const overlay = document.querySelector(".mantine-Drawer-overlay");
    expect(overlay).not.toBeNull();
    expect(overlay!.getAttribute("style")).toContain("--overlay-filter: blur(");
    expect(overlay!.getAttribute("style")).toContain("--overlay-bg: rgba(0, 0, 0, 0.45)");
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  test("'Mark all as seen' posts seen-all and clears the badge", async () => {
    let unread = 2;
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (method === "POST" && u.endsWith("/api/v1/notifications/seen-all")) {
        unread = 0; // server marked everything seen
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (u.startsWith("/api/v1/notifications") && u.includes("wasSeen=false")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: unread }));
      }
      if (u.startsWith("/api/v1/notifications")) {
        return Promise.resolve(jsonResponse(200, { items: [UNSEEN], page: 1, pageSize: 50, total: 1 }));
      }
      return Promise.resolve(jsonResponse(404, {}));
    });

    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);
    await user.click(await screen.findByRole("button", { name: /2 unread/i })); // open the modal
    await user.click(await screen.findByRole("button", { name: /mark all as seen/i }));

    await waitFor(() => {
      expect(
        mockFetch.mock.calls.some(
          ([u, init]) =>
            String(u).endsWith("/api/v1/notifications/seen-all") && (init?.method ?? "GET") === "POST",
        ),
      ).toBe(true);
    });
    // Badge cleared (bell aria-label reflects 0 unread) and the bulk action is gone.
    await screen.findByRole("button", { name: /0 unread/i });
    expect(screen.queryByRole("button", { name: /mark all as seen/i })).not.toBeInTheDocument();
  });

  test("opening lists notifications with distinct seen vs unseen affordances", async () => {
    setupMocks(mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));

    // Both messages render, localized from their structured type + interpolated names.
    const unseenRow = (await screen.findByText(UNSEEN_TEXT)).closest("li")!;
    const seenRow = screen.getByText(SEEN_TEXT).closest("li")!;

    // Unseen row: offers Mark-as-seen, but no Mark-as-unseen.
    expect(within(unseenRow).getByRole("button", { name: /as seen$/i })).toBeInTheDocument();
    expect(within(unseenRow).queryByRole("button", { name: /as unseen$/i })).toBeNull();
    // Seen row: no Mark-as-seen, but offers Mark-as-unseen.
    expect(within(seenRow).queryByRole("button", { name: /as seen$/i })).toBeNull();
    expect(within(seenRow).getByRole("button", { name: /as unseen$/i })).toBeInTheDocument();
  });

  test("Mark as seen posts to the seen endpoint", async () => {
    setupMocks(mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    // The per-row action (aria-label "Mark notification 1 as seen"), not the bulk "Mark all as seen".
    await user.click(await screen.findByRole("button", { name: /notification 1 as seen/i }));

    await waitFor(() => {
      expect(
        mockFetch.mock.calls.some(
          ([url, init]) =>
            String(url) === "/api/v1/notifications/1/seen" && (init as RequestInit)?.method === "POST",
        ),
      ).toBe(true);
    });
  });

  test("Mark as unseen posts to the unseen endpoint (seen rows only)", async () => {
    setupMocks(mockFetch, [SEEN]);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await user.click(await screen.findByRole("button", { name: /as unseen$/i }));

    await waitFor(() => {
      expect(
        mockFetch.mock.calls.some(
          ([url, init]) =>
            String(url) === `/api/v1/notifications/${SEEN.id}/unseen` &&
            (init as RequestInit)?.method === "POST",
        ),
      ).toBe(true);
    });
  });

  test("Go to navigates to the link's relative path and closes the modal", async () => {
    // Use the cross-origin SEEN link to prove the origin is stripped.
    setupMocks(mockFetch, [SEEN]);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    expect(screen.getByTestId("path")).toHaveTextContent("/");
    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await user.click(await screen.findByRole("button", { name: /go to/i }));

    expect(screen.getByTestId("path")).toHaveTextContent("/intro");
    // Modal content is gone once closed.
    await waitFor(() => expect(screen.queryByRole("button", { name: /go to/i })).toBeNull());
  });

  test("Go to on an unseen notification also marks it as seen", async () => {
    setupMocks(mockFetch, [UNSEEN]);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await user.click(await screen.findByRole("button", { name: /go to/i }));

    expect(screen.getByTestId("path")).toHaveTextContent("/feedback/5/view");
    await waitFor(() =>
      expect(
        mockFetch.mock.calls.some(
          ([url, init]) =>
            String(url) === "/api/v1/notifications/1/seen" && (init as RequestInit)?.method === "POST",
        ),
      ).toBe(true),
    );
  });

  test("Go to on an already-seen notification does not re-post seen", async () => {
    setupMocks(mockFetch, [SEEN]);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await user.click(await screen.findByRole("button", { name: /go to/i }));

    expect(screen.getByTestId("path")).toHaveTextContent("/intro");
    expect(
      mockFetch.mock.calls.some(
        ([, init]) => ((init as RequestInit | undefined)?.method ?? "GET") === "POST",
      ),
    ).toBe(false);
  });

  test("a notification with no link shows no Go to button", async () => {
    const linkless: Item = {
      ...UNSEEN,
      id: 3,
      type: "FEEDBACK_REJECTED_TO_REQUESTER",
      params: { provider: "Pat Provider", subject: "Sam Subject" },
      link: null,
    };
    setupMocks(mockFetch, [linkless]);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    const row = (
      await screen.findByText("Pat Provider declined to provide feedback about Sam Subject.")
    ).closest("li")!;
    expect(within(row).queryByRole("button", { name: /go to/i })).toBeNull();
    // Mark as seen is still offered (it is unseen).
    expect(within(row).getByRole("button", { name: /as seen$/i })).toBeInTheDocument();
  });

  test("closing the modal does not navigate", async () => {
    setupMocks(mockFetch);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await screen.findByText(UNSEEN_TEXT);

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("button", { name: /go to/i })).toBeNull());
    expect(screen.getByTestId("path")).toHaveTextContent("/");
  });

  test("Delete issues DELETE for that notification", async () => {
    setupMocks(mockFetch, [SEEN]);
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      if (method === "DELETE" && /\/api\/v1\/notifications\/\d+$/.test(u)) {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (u.startsWith("/api/v1/notifications") && u.includes("wasSeen=false")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: 0 }));
      }
      if (u.startsWith("/api/v1/notifications")) {
        return Promise.resolve(jsonResponse(200, { items: [SEEN], page: 1, pageSize: 50, total: 1 }));
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await user.click(await screen.findByRole("button", { name: `Delete notification ${SEEN.id}` }));

    await waitFor(() => {
      expect(
        mockFetch.mock.calls.some(
          ([url, init]) =>
            String(url) === `/api/v1/notifications/${SEEN.id}` &&
            (init as RequestInit)?.method === "DELETE",
        ),
      ).toBe(true);
    });
  });

  test("no pager renders when everything fits on one page", async () => {
    setupMocks(mockFetch, [UNSEEN, SEEN]);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await screen.findByText(UNSEEN_TEXT);
    expect(screen.queryByRole("button", { name: "2" })).toBeNull();
  });

  test("a pager appears past one page and fetches the requested page", async () => {
    // 120 rows server-side: 3 pages of 50. The mock echoes the requested page.
    mockFetch.mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith("/api/v1/notifications") && u.includes("wasSeen=false")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: 0 }));
      }
      if (u.startsWith("/api/v1/notifications")) {
        const page = Number(new URLSearchParams(u.split("?")[1]).get("page") ?? "1");
        const item = { ...SEEN, id: 100 + page, params: { provider: `Page ${page}`, subject: "Kim Coder" } };
        return Promise.resolve(jsonResponse(200, { items: [item], page, pageSize: 50, total: 120 }));
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await screen.findByText(/You reached out to Page 1/);

    await user.click(screen.getByRole("button", { name: "2" }));
    await screen.findByText(/You reached out to Page 2/);
    expect(
      mockFetch.mock.calls.some(([u]) => String(u).includes("page=2")),
    ).toBe(true);

    // Reopening always lands back on the newest page.
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: /unread/i }));
    await screen.findByText(/You reached out to Page 1/);
  });

  test("renders the 'about yourself' wording when params carry the self context", async () => {
    const selfNote: Item = {
      ...UNSEEN,
      id: 4,
      type: "FEEDBACK_REQUESTED_TO_REQUESTER",
      params: { provider: "Pat Provider", self: "self" },
      link: null,
    };
    setupMocks(mockFetch, [selfNote]);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    expect(
      await screen.findByText("You asked Pat Provider for feedback on your performance."),
    ).toBeInTheDocument();
  });

  test("renders the career-position notification with a locale-formatted start date", async () => {
    const note: Item = {
      ...UNSEEN,
      id: 5,
      type: "CAREER_POSITION_STARTED_TO_USER",
      params: { manager: "Mona Manager", startDate: "2026-08-10" },
      link: "/users/2/career",
    };
    setupMocks(mockFetch, [note]);
    const user = userEvent.setup();
    renderWithProviders(<NotificationsButton />);

    await user.click(await screen.findByRole("button", { name: /unread/i }));
    expect(
      await screen.findByText(
        "Mona Manager recorded a new position in your career progression, starting Aug 10, 2026.",
      ),
    ).toBeInTheDocument();
  });
});

describe("NotificationsButton — document sharing wording (v4.8.0)", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
  });

  afterEach(async () => {
    await i18n.changeLanguage("en");
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const note = (id: number, type: string, params: Record<string, string>, link: string | null): Item => ({
    id,
    recipientId: 7,
    timestamp: Date.now(),
    wasSeen: false,
    type,
    params,
    link,
  });

  async function openBell() {
    await userEvent.setup().click(await screen.findByRole("button", { name: /unread/i }));
  }

  test("every branch of the goal wording: started (with and without an end date), stopped, withdrawn by the author, and the sharer's own copy", async () => {
    const rows: Item[] = [
      note(31, "GOAL_SHARED", { sharer: "Sue Sharer" }, "/goals/5/view"),
      note(32, "GOAL_SHARED", { sharer: "Sue Sharer", expiresOn: "2026-12-31" }, "/goals/5/view"),
      // The sharer stopped it herself (actor == sharer) — and the actor-less shape reads the same.
      note(33, "GOAL_SHARE_WITHDRAWN", { sharer: "Sue Sharer", sharee: "Me", actor: "Sue Sharer" }, null),
      note(34, "GOAL_SHARE_WITHDRAWN", { sharer: "Sue Sharer" }, null),
      // The author withdrew it (actor != sharer) — the sharee's copy.
      note(35, "GOAL_SHARE_WITHDRAWN", { sharer: "Sue Sharer", sharee: "Me", actor: "Olga Author" }, null),
      // The sharer's own copy of an author withdrawal.
      note(
        36,
        "GOAL_SHARE_WITHDRAWN",
        { sharer: "Sue Sharer", sharee: "Ben Bystander", actor: "Olga Author", self: "sharer" },
        "/shares?tab=byMe",
      ),
    ];
    setupMocks(mockFetch, rows, 6);
    renderWithProviders(<Harness />);
    await openBell();

    expect(await screen.findByText("Sue Sharer shared a goal with you.")).toBeInTheDocument();
    // The end date is formatted for the viewer's locale, never the raw ISO.
    expect(screen.getByText("Sue Sharer shared a goal with you. Access lasts until Dec 31, 2026.")).toBeInTheDocument();
    expect(screen.getAllByText("Sue Sharer stopped sharing a goal with you.")).toHaveLength(2);
    expect(
      screen.getByText("Olga Author withdrew your access to a goal that Sue Sharer had shared with you."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Olga Author withdrew your share of a goal with Ben Bystander."),
    ).toBeInTheDocument();
  });

  test("links: a started share goes to the document, the sharee's withdrawal has none, the sharer's copy keeps its query string", async () => {
    const rows: Item[] = [
      note(41, "GOAL_SHARED", { sharer: "Sue Sharer" }, "/goals/5/view"),
      note(42, "GOAL_SHARE_WITHDRAWN", { sharer: "Sue Sharer", sharee: "Me", actor: "Olga Author" }, null),
      note(
        43,
        "GOAL_SHARE_WITHDRAWN",
        { sharer: "Sue Sharer", sharee: "Ben Bystander", actor: "Olga Author", self: "sharer" },
        "/shares?tab=byMe",
      ),
    ];
    setupMocks(mockFetch, rows, 3);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(await screen.findByRole("button", { name: /unread/i }));

    // No link → no Go to action (the null link is handled, not navigated).
    await screen.findByText(/withdrew your access/);
    expect(screen.queryByRole("button", { name: "Go to notification 42" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Go to notification 43" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/shares?tab=byMe");
  });

  test("the succession copies are content-free: they name the sharer and nothing else", async () => {
    const rows: Item[] = [
      // Extra params a hostile/legacy row might carry must never surface in the text.
      note(51, "SUCCESSION_PLAN_SHARED", { sharer: "Sue Sharer", expiresOn: "2026-12-31", person: "Sam Seat" }, "/succession/5/view"),
      note(52, "SUCCESSION_PLAN_SHARE_WITHDRAWN", { sharer: "Sue Sharer" }, null),
      note(53, "SUCCESSION_PLAN_SHARE_WITHDRAWN", { sharer: "Sue Sharer", self: "sharer" }, "/shares?tab=byMe"),
    ];
    setupMocks(mockFetch, rows, 3);
    renderWithProviders(<Harness />);
    await openBell();

    expect(await screen.findByText("Sue Sharer shared a succession plan with you.")).toBeInTheDocument();
    expect(screen.getByText("You no longer have access to a succession plan Sue Sharer shared with you.")).toBeInTheDocument();
    expect(screen.getByText("The owner of a succession plan withdrew your share of it.")).toBeInTheDocument();
    expect(screen.queryByText(/Sam Seat|2026|Dec 31/)).toBeNull();
  });

  test.each(["en", "pl"] as const)(
    "the days-off calendar copies name the person, read their/swój for an own share and carry the until variants (%s)",
    async (lang) => {
      await i18n.changeLanguage(lang);
      const link = "/days-off?tab=calendar&scope=shared&user=5";
      const rows: Item[] = [
        note(201, "DAYS_OFF_CALENDAR_SHARED", { sharer: "Mia Manager", person: "Pat Person" }, link),
        note(202, "DAYS_OFF_CALENDAR_SHARED", { sharer: "Mia Manager", person: "Pat Person", expiresOn: "2026-12-31" }, link),
        note(203, "DAYS_OFF_CALENDAR_SHARED", { sharer: "Pat Person", person: "Pat Person", self: "own" }, link),
        note(204, "DAYS_OFF_CALENDAR_SHARED", { sharer: "Pat Person", person: "Pat Person", self: "own", expiresOn: "2026-12-31" }, link),
        note(205, "DAYS_OFF_CALENDAR_SHARE_WITHDRAWN", { sharer: "Mia Manager", sharee: "Me", actor: "Mia Manager", person: "Pat Person" }, null),
        note(206, "DAYS_OFF_CALENDAR_SHARE_WITHDRAWN", { sharer: "Mia Manager", sharee: "Me", actor: "Pat Person", person: "Pat Person" }, null),
        note(
          207,
          "DAYS_OFF_CALENDAR_SHARE_WITHDRAWN",
          { sharer: "Mia Manager", sharee: "Ben", actor: "Pat Person", person: "Pat Person", self: "sharer" },
          "/shares?tab=byMe",
        ),
        note(208, "DAYS_OFF_CALENDAR_SHARE_WITHDRAWN", { sharer: "Pat Person", sharee: "Me", actor: "Pat Person", person: "Pat Person", self: "own" }, null),
        note(209, "DAYS_OFF_CALENDARS_BATCH_SHARED", { sharer: "Mia Manager", count: "3" }, "/days-off?tab=calendar&scope=shared"),
        note(210, "DAYS_OFF_CALENDARS_BATCH_SHARED", { sharer: "Mia Manager", count: "1", expiresOn: "2026-12-31" }, "/days-off?tab=calendar&scope=shared"),
      ];
      setupMocks(mockFetch, rows, rows.length);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(/ }));
      const items = await screen.findAllByRole("listitem");
      expect(items).toHaveLength(rows.length);
      for (const item of items) {
        const text = item.textContent ?? "";
        expect(text, text).not.toMatch(/notifications\.event|DAYS_OFF|CalendarShare|Shared\b/);
        expect(text).toMatch(/[.]/);
      }
      const text = items.map((item) => item.textContent ?? "").join("\n");
      if (lang === "en") {
        expect(text).toContain("Mia Manager shared Pat Person's days-off calendar with you.");
        expect(text).toContain("Mia Manager shared Pat Person's days-off calendar with you. Access lasts until Dec 31, 2026.");
        expect(text).toContain("Pat Person shared their days-off calendar with you.");
        expect(text).toContain("Pat Person shared their days-off calendar with you. Access lasts until Dec 31, 2026.");
        expect(text).toContain("Mia Manager stopped sharing Pat Person's days-off calendar with you.");
        expect(text).toContain(
          "Pat Person withdrew your access to the days-off calendar of Pat Person that Mia Manager had shared with you.",
        );
        expect(text).toContain("Pat Person withdrew your share of the days-off calendar of Pat Person with Ben.");
        expect(text).toContain("Pat Person stopped sharing their days-off calendar with you.");
        expect(text).toContain("Mia Manager shared 3 days-off calendars with you.");
        expect(text).toContain("Mia Manager shared 1 days-off calendar with you. Access lasts until Dec 31, 2026.");
      } else {
        expect(text).toContain("Mia Manager udostępnił/a Ci kalendarz dni wolnych osoby Pat Person.");
        expect(text).toContain("Pat Person udostępnił/a Ci swój kalendarz dni wolnych.");
        expect(text).toContain("Mia Manager wycofał/a Twój dostęp do kalendarza dni wolnych osoby Pat Person.");
        expect(text).toContain("Mia Manager udostępnił/a Ci 3 kalendarze dni wolnych.");
      }
      if (lang === "en") {
        await userEvent.setup().click(screen.getByRole("button", { name: "Go to notification 209" }));
        expect(screen.getByTestId("path")).toHaveTextContent("/days-off?tab=calendar&scope=shared");
      }
    },
  );

  test.each(["en", "pl"] as const)(
    "the pulse results copies name the team and carry the until / author / sharer variants (%s)",
    async (lang) => {
      await i18n.changeLanguage(lang);
      const link = "/pulse?tab=results&view=shared&team=5";
      const rows: Item[] = [
        note(301, "PULSE_RESULTS_SHARED", { sharer: "Sue Sharer", team: "AAA" }, link),
        note(302, "PULSE_RESULTS_SHARED", { sharer: "Sue Sharer", team: "AAA", expiresOn: "2026-12-31" }, link),
        note(303, "PULSE_RESULTS_SHARE_WITHDRAWN", { sharer: "Sue Sharer", sharee: "Me", actor: "Sue Sharer", team: "AAA" }, null),
        note(304, "PULSE_RESULTS_SHARE_WITHDRAWN", { sharer: "Sue Sharer", sharee: "Me", actor: "Olga Author", team: "AAA" }, null),
        note(
          305,
          "PULSE_RESULTS_SHARE_WITHDRAWN",
          { sharer: "Sue Sharer", sharee: "Ben", actor: "Olga Author", team: "AAA", self: "sharer" },
          "/shares?tab=byMe",
        ),
      ];
      setupMocks(mockFetch, rows, rows.length);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(/ }));
      const items = await screen.findAllByRole("listitem");
      expect(items).toHaveLength(rows.length);
      for (const item of items) {
        const text = item.textContent ?? "";
        expect(text, text).not.toMatch(/notifications\.event|PULSE_RESULTS|pulseResults|\{\{/);
        expect(text).toContain("AAA");
      }
      const text = items.map((item) => item.textContent ?? "").join("\n");
      if (lang === "en") {
        expect(text).toContain("Sue Sharer shared the pulse survey results of AAA with you.");
        expect(text).toContain("Sue Sharer shared the pulse survey results of AAA with you. Access lasts until Dec 31, 2026.");
        expect(text).toContain("Sue Sharer stopped sharing the pulse survey results of AAA with you.");
        expect(text).toContain(
          "Olga Author withdrew your access to the pulse survey results of AAA that Sue Sharer had shared with you.",
        );
        expect(text).toContain("Olga Author withdrew your share of the pulse survey results of AAA with Ben.");
      } else {
        expect(text).toContain("Sue Sharer udostępnił/a Ci wyniki ankiety pulsu zespołu AAA.");
        expect(text).toContain("Sue Sharer wycofał/a Twój dostęp do wyników ankiety pulsu zespołu AAA.");
        expect(text).toContain(
          "Olga Author wycofał/a Twój dostęp do wyników ankiety pulsu zespołu AAA udostępnionych Ci przez Sue Sharer.",
        );
        expect(text).toContain("Olga Author wycofał/a Twoje udostępnienie wyników ankiety pulsu zespołu AAA osobie Ben.");
      }
    },
  );

  const SHARE_TYPES = [
    "FEEDBACK",
    "ONE_ON_ONE",
    "GOAL",
    "TEAM_KPI",
    "PERFORMANCE_REVIEW",
    "IMPACT_ENTRY",
    "SUCCESSION_PLAN",
  ] as const;

  test.each(["en", "pl"] as const)(
    "all 14 share types render real %s wording (never a raw key or type name)",
    async (lang) => {
      await i18n.changeLanguage(lang);
      const rows: Item[] = SHARE_TYPES.flatMap((area, i) => [
        note(100 + i * 10, `${area}_SHARED`, { sharer: "Sue Sharer", expiresOn: "2026-12-31" }, null),
        note(101 + i * 10, `${area}_SHARE_WITHDRAWN`, { sharer: "Sue Sharer", sharee: "Me", actor: "Sue Sharer" }, null),
        note(102 + i * 10, `${area}_SHARE_WITHDRAWN`, { sharer: "Sue Sharer", sharee: "Me", actor: "Olga Author" }, null),
        note(103 + i * 10, `${area}_SHARE_WITHDRAWN`, { sharer: "Sue Sharer", sharee: "Ben", actor: "Olga Author", self: "sharer" }, null),
      ]);
      setupMocks(mockFetch, rows, rows.length);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(/ }));

      const items = await screen.findAllByRole("listitem");
      expect(items).toHaveLength(rows.length);
      for (const item of items) {
        const text = item.textContent ?? "";
        expect(text, text).not.toMatch(/notifications\.event|_SHARE|_SHARED|ShareWithdrawn|Shared\b/);
        // Every row names a person (sharer, actor or owner wording) and is a real sentence.
        expect(text).toMatch(/Sue Sharer|Olga Author|owner|Właściciel/);
        expect(text).toMatch(/[.]/);
      }
      if (lang === "pl") {
        // The inclusive slash form and the per-noun case.
        expect(screen.getAllByText(/udostępnił\/a Ci cel/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/wycofał\/a Twój dostęp do oceny okresowej/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/udostępnił\/a Ci wpis z dziennika wpływu/).length).toBeGreaterThan(0);
      }
    },
  );
  test("the mass-share summary is count-aware (1 vs 3, with and without an end date) and opens the Shared screen", async () => {
    const rows: Item[] = [
      note(61, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "1" }, "/shares"),
      note(62, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "3" }, "/shares"),
      note(63, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "3", expiresOn: "2026-12-31" }, "/shares"),
      note(64, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "1", expiresOn: "2026-12-31" }, "/shares"),
    ];
    setupMocks(mockFetch, rows, 4);
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(await screen.findByRole("button", { name: /unread/i }));

    expect(await screen.findByText("Sue Sharer shared 1 performance review with you.")).toBeInTheDocument();
    expect(screen.getByText("Sue Sharer shared 3 performance reviews with you.")).toBeInTheDocument();
    expect(
      screen.getByText("Sue Sharer shared 3 performance reviews with you. Access lasts until Dec 31, 2026."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Sue Sharer shared 1 performance review with you. Access lasts until Dec 31, 2026."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Go to notification 62" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/shares");
  });

  test.each(["en", "pl"] as const)(
    "a mass-share summary with a missing or garbled count renders the count-neutral base wording (%s)",
    async (lang) => {
      await i18n.changeLanguage(lang);
      const rows: Item[] = [
        note(81, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer" }, "/shares"),
        note(82, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "abc" }, "/shares"),
        note(83, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", expiresOn: "2026-12-31" }, "/shares"),
      ];
      setupMocks(mockFetch, rows, 3);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(|unread/i }));

      const items = await screen.findAllByRole("listitem");
      expect(items).toHaveLength(3);
      const texts = items.map((i) => i.textContent ?? "");
      const base = lang === "en" ? "Sue Sharer shared performance reviews with you." : "Sue Sharer udostępnił/a Ci oceny okresowe.";
      expect(texts.filter((x) => x.includes(base))).toHaveLength(3);
      for (const x of texts) expect(x, x).not.toMatch(/notifications\.event|NaN|abc|performanceReviewsBatchShared/);
      expect(texts.some((x) => /2026|Dec 31|gru/.test(x))).toBe(true);
    },
  );

  test("the Polish mass-share summary picks the right plural form for 1, 2 and 5 (inclusive slash form)", async () => {
    await i18n.changeLanguage("pl");
    const rows: Item[] = [
      note(71, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "1" }, "/shares"),
      note(72, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "2" }, "/shares"),
      note(73, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "5" }, "/shares"),
      note(74, "PERFORMANCE_REVIEWS_BATCH_SHARED", { sharer: "Sue Sharer", count: "5", expiresOn: "2026-12-31" }, "/shares"),
    ];
    setupMocks(mockFetch, rows, 4);
    renderWithProviders(<Harness />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /\(/ }));

    expect(await screen.findByText("Sue Sharer udostępnił/a Ci 1 ocenę okresową.")).toBeInTheDocument();
    expect(screen.getByText("Sue Sharer udostępnił/a Ci 2 oceny okresowe.")).toBeInTheDocument();
    expect(screen.getByText("Sue Sharer udostępnił/a Ci 5 ocen okresowych.")).toBeInTheDocument();
    expect(screen.getByText(/Sue Sharer udostępnił\/a Ci 5 ocen okresowych\. Dostęp obowiązuje do /)).toBeInTheDocument();
  });

  describe("the data-grid save summary (TEAM_KPI_VALUES_UPDATED_TO_MEMBER, v4.25.0)", () => {
    const params = (counts: { recorded: number; corrected: number; removed: number }) => ({
      manager: "Mona Manager",
      title: "Uptime",
      team: "Team AAA",
      kpiType: "PERCENTAGE",
      count: String(counts.recorded + counts.corrected + counts.removed),
      recorded: String(counts.recorded),
      corrected: String(counts.corrected),
      removed: String(counts.removed),
    });
    const link = "/team-kpis/5/view";

    test("words each single kind, the mixed form, singular and plural (en)", async () => {
      const rows: Item[] = [
        note(91, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 3, corrected: 0, removed: 0 }), link),
        note(92, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 2, removed: 0 }), link),
        note(93, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 0, removed: 4 }), link),
        note(94, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 2, corrected: 1, removed: 1 }), link),
        note(95, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", { ...params({ recorded: 1, corrected: 0, removed: 1 }), count: "2" }, link),
      ];
      setupMocks(mockFetch, rows, 5);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(|unread/i }));

      expect(await screen.findByText('Mona Manager recorded 3 values for the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      expect(screen.getByText('Mona Manager corrected 2 data points of the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      expect(screen.getByText('Mona Manager removed 4 values from the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      // Mixed kinds use the neutral plural wording over the total.
      expect(screen.getByText('Mona Manager updated 4 data points of the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      expect(screen.getByText('Mona Manager updated 2 data points of the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
    });

    test("a single-kind singular uses the _one form", async () => {
      // The server mints the summary from two changes up, but the renderer must still be total.
      const rows: Item[] = [
        note(96, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 1, corrected: 0, removed: 0 }), link),
        note(97, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 1, removed: 0 }), link),
        note(98, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 0, removed: 1 }), link),
      ];
      setupMocks(mockFetch, rows, 3);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(|unread/i }));

      expect(await screen.findByText('Mona Manager recorded 1 value for the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      expect(screen.getByText('Mona Manager corrected 1 data point of the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
      expect(screen.getByText('Mona Manager removed 1 value from the KPI "Uptime" of team Team AAA.')).toBeInTheDocument();
    });

    test("a missing or garbled count renders the count-neutral wording", async () => {
      const rows: Item[] = [
        note(99, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", { manager: "Mona Manager", title: "Uptime", team: "Team AAA" }, link),
        note(100, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", { ...params({ recorded: 2, corrected: 0, removed: 0 }), count: "abc" }, link),
      ];
      setupMocks(mockFetch, rows, 2);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(|unread/i }));

      const items = await screen.findAllByRole("listitem");
      const texts = items.map((i) => i.textContent ?? "");
      expect(texts.filter((x) => x.includes('Mona Manager updated the data of the KPI "Uptime" of team Team AAA.'))).toHaveLength(2);
      for (const x of texts) expect(x, x).not.toMatch(/notifications\.event|NaN|abc|teamKpiValuesUpdated/);
    });

    test("the Polish forms decline the noun and keep the inclusive slash verbs", async () => {
      await i18n.changeLanguage("pl");
      const rows: Item[] = [
        note(101, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 2, corrected: 1, removed: 0 }), link),
        note(102, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 5, corrected: 0, removed: 0 }), link),
        note(103, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 0, removed: 2 }), link),
        note(104, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 0, corrected: 3, removed: 2 }), link),
      ];
      setupMocks(mockFetch, rows, 4);
      renderWithProviders(<Harness />);
      await userEvent.setup().click(await screen.findByRole("button", { name: /\(/ }));

      expect(await screen.findByText("Mona Manager zaktualizował/zaktualizowała 3 punkty danych KPI „Uptime” zespołu Team AAA.")).toBeInTheDocument();
      expect(screen.getByText("Mona Manager zapisał/zapisała 5 wartości w KPI „Uptime” zespołu Team AAA.")).toBeInTheDocument();
      expect(screen.getByText("Mona Manager usunął/usunęła 2 wartości z KPI „Uptime” zespołu Team AAA.")).toBeInTheDocument();
      expect(screen.getByText("Mona Manager zaktualizował/zaktualizowała 5 punktów danych KPI „Uptime” zespołu Team AAA.")).toBeInTheDocument();
    });

    test("a row links to the KPI", async () => {
      setupMocks(mockFetch, [note(105, "TEAM_KPI_VALUES_UPDATED_TO_MEMBER", params({ recorded: 2, corrected: 0, removed: 0 }), link)], 1);
      renderWithProviders(<Harness />);
      const user = userEvent.setup();
      await user.click(await screen.findByRole("button", { name: /unread/i }));
      await user.click(await screen.findByRole("button", { name: "Go to notification 105" }));
      expect(screen.getByTestId("path")).toHaveTextContent("/team-kpis/5/view");
    });
  });
});
