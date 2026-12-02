import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import TeamDetails from "./TeamDetails";
import { jsonResponse } from "../test/http";

const TOKEN_KEY = "lettuce.auth.token";
const ROLE_KEY = "lettuce.auth.roles";

type FetchMock = ReturnType<typeof vi.fn>;


type UserItem = { id: number; name: string; email: string; roles: Array<"ADMIN"> };

function usersPage(items: UserItem[]) {
  return jsonResponse(200, { items, page: 1, pageSize: 100, total: items.length });
}

// Team 3 is managed by user 10; its members are users 1 and 2. The single-team GET carries
// the manager enrichment (managerName/managerDeleted) the details fields render.
const TEAM = {
  id: 3,
  name: "Platform",
  managerId: 10,
  memberIds: [1, 2],
  managerName: "Mona Manager",
  managerDeleted: false,
};
const MEMBERS: UserItem[] = [
  { id: 1, name: "Carol", email: "carol@example.com", roles: [] },
  { id: 2, name: "Dave", email: "dave@example.com", roles: [] },
];
const ALL_USERS: UserItem[] = [
  ...MEMBERS,
  { id: 9, name: "Erin", email: "erin@example.com", roles: [] },
  { id: 10, name: "Mona Manager", email: "mona@example.com", roles: ["ADMIN"] },
];

function isMembersUrl(url: string) {
  return url.startsWith("/api/v1/users?") && url.includes("teamId=3");
}
function isPoolUrl(url: string) {
  return url.startsWith("/api/v1/users?") && !url.includes("teamId=");
}
// The manager view's subordinates grid (TeamMembersTable pinned to the team, v2.5.5).
function isGridUrl(url: string) {
  return url.startsWith("/api/v1/teams/members?");
}
function gridPage() {
  return jsonResponse(200, {
    items: [
      { userId: 1, name: "Carol", email: "carol@example.com", teamId: 3, teamName: "Platform" },
    ],
    page: 1,
    pageSize: 100,
    total: 1,
  });
}

function renderTeamDetails(id: number | string = 3, search = "") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[`/teams/${id}/details${search}`]}>
          <Routes>
            <Route path="/teams/:id/details" element={<TeamDetails />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

// Mocks team(3)/members/pool happy-path; the PUT that adds Erin (id 9) yields `putResult`.
function mockAddError(mockFetch: FetchMock, putResult: () => Promise<Response>) {
  mockFetch.mockImplementation((url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "PUT" && url === "/api/v1/teams/3/members/9") return putResult();
    if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
    if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
    if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
    return Promise.resolve(jsonResponse(404, {}));
  });
}

// Pick "Erin" from the add picker and click Add.
async function addErin(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText("Carol");
  await user.click(screen.getByPlaceholderText("Pick a user"));
  const listbox = await screen.findByRole("listbox", { hidden: true });
  await user.click(within(listbox).getByText("Erin"));
  await user.click(screen.getByRole("button", { name: /^add$/i }));
}

describe("TeamDetails page", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
    localStorage.setItem(ROLE_KEY, JSON.stringify(["ADMIN"]));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("renders heading and the team's members, querying by teamId", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByRole("heading", { name: "Team details" })).toBeInTheDocument();
    // The default back link is the unified drill-down label (v3.5.0).
    expect(await screen.findByRole("link", { name: "← Back to Teams" })).toHaveAttribute("href", "/teams");
    // The identity fields: team name, and the manager as a details link (v2.5.3).
    expect(await screen.findByText("Platform")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "User details for Mona Manager" })).toHaveAttribute(
      "href",
      "/users/10/details?name=Mona+Manager&from=members&teamId=3&back=%2Fteams%2F3%2Fdetails",
    );
    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument();
    expect(await screen.findByText("Carol")).toBeInTheDocument();
    expect(screen.getByText("dave@example.com")).toBeInTheDocument();

    const membersCall = mockFetch.mock.calls.find(([u]) => typeof u === "string" && isMembersUrl(u));
    expect(membersCall).toBeDefined();
  });

  test("a deleted manager renders as dimmed plain text with no details link", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") {
        return Promise.resolve(jsonResponse(200, { ...TEAM, managerDeleted: true }));
      }
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByText(/^Mona Manager \(deleted\)$/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "User details for Mona Manager" })).toBeNull();
  });

  test("a manager who is the current user stays a plain chip — no details link", async () => {
    localStorage.setItem("lettuce.auth.userId", "10");
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isGridUrl(url)) return Promise.resolve(gridPage());
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByText("Mona Manager")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "User details for Mona Manager" })).toBeNull();
  });

  test("the team's manager sees the subordinates card grid instead of the roster (v2.5.5)", async () => {
    localStorage.setItem("lettuce.auth.userId", "10");
    localStorage.setItem(ROLE_KEY, "[]"); // the manager, not an admin
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isGridUrl(url)) return Promise.resolve(gridPage());
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByRole("heading", { name: "Subordinates" })).toBeInTheDocument();
    // The grid fetched the managed view pinned to this team.
    await waitFor(() => {
      expect(
        mockFetch.mock.calls.some(
          ([u]) =>
            typeof u === "string" && isGridUrl(u) && u.includes("view=managed") && u.includes("teamId=3"),
        ),
      ).toBe(true);
    });
    // A non-admin manager gets no roster section at all: no Members header, no table.
    expect(screen.queryByRole("heading", { name: "Members" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  test("an admin who manages the team gets the grid AND the roster management, stacked", async () => {
    localStorage.setItem("lettuce.auth.userId", "10"); // roles stay ADMIN from beforeEach
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isGridUrl(url)) return Promise.resolve(gridPage());
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByRole("heading", { name: "Subordinates" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Members" })).toBeInTheDocument();
    // The roster's admin management is intact below the grid.
    expect(await screen.findByPlaceholderText("Pick a user")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  test("?from=myTeams routes the back link to the My teams tab", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3, "?from=myTeams");

    expect(await screen.findByRole("link", { name: "← Back to My teams" })).toHaveAttribute(
      "href",
      "/?tab=myTeams",
    );
  });

  test("opened from the org chart, the back link returns to /org instead of the teams list", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3, "?from=org");

    expect(await screen.findByRole("link", { name: "← Back to Org chart" })).toHaveAttribute(
      "href",
      "/org",
    );
    expect(screen.queryByRole("link", { name: "← Back to Teams" })).not.toBeInTheDocument();
  });

  // v4.6.0 — an explicit `?back=` (the badge/person-cell emitters send the page they sit on) wins
  // the destination; a recognised `from` keeps the label, else the label follows the destination.
  function mockHappyPath() {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
  }

  test("?back= returns to the exact URL and is labelled after it", async () => {
    mockHappyPath();
    renderTeamDetails(3, `?back=${encodeURIComponent("/?tab=managers")}`);

    expect(await screen.findByRole("link", { name: "← Back to My managers" })).toHaveAttribute(
      "href",
      "/?tab=managers",
    );
  });

  test("from keeps naming the label while back wins the destination, and every outgoing link returns here with both", async () => {
    mockHappyPath();
    const back = "/feedback?tab=team";
    renderTeamDetails(3, `?from=myTeams&back=${encodeURIComponent(back)}`);

    expect(await screen.findByRole("link", { name: "← Back to My teams" })).toHaveAttribute("href", back);
    const here = encodeURIComponent(`/teams/3/details?from=myTeams&back=${encodeURIComponent(back)}`);
    // The manager chip, the roster names and the KPI button all carry this page's own URL.
    expect(screen.getByRole("link", { name: "User details for Mona Manager" })).toHaveAttribute(
      "href",
      `/users/10/details?name=Mona+Manager&from=members&teamId=3&back=${here}`,
    );
  });

  test("a hostile back is ignored — the default label and destination", async () => {
    mockHappyPath();
    renderTeamDetails(3, `?back=${encodeURIComponent("//evil.example")}`);
    expect(await screen.findByRole("link", { name: "← Back to Teams" })).toHaveAttribute("href", "/teams");
  });

  test("non-admin gets a read-only roster: no add picker, no remove buttons", async () => {
    localStorage.setItem(ROLE_KEY, "[]");
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      // The full-user-pool query (add picker) must not run for non-admins.
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    // Not redirected away: the roster renders.
    expect(await screen.findByRole("heading", { name: "Team details" })).toBeInTheDocument();
    expect(await screen.findByText("Carol")).toBeInTheDocument();
    expect(screen.getByText("dave@example.com")).toBeInTheDocument();

    // No management controls.
    expect(screen.queryByLabelText("Add a user")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^more actions for /i })).not.toBeInTheDocument();

    // But the Feedback actions menu IS available to non-admins — it is for everyone.
    expect(screen.getByRole("button", { name: "Feedback actions for Carol" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Feedback actions for Dave" })).toBeInTheDocument();

    // And so are the User details links, carrying the members origin + teamId back here —
    // the manager field's link first (it sits above the table), then the member rows.
    const detailLinks = screen.getAllByRole("link", { name: /^user details for /i });
    expect(detailLinks).toHaveLength(3);
    expect(detailLinks[0]).toHaveAttribute(
      "href",
      "/users/10/details?name=Mona+Manager&from=members&teamId=3&back=%2Fteams%2F3%2Fdetails",
    );
    expect(detailLinks[1]).toHaveAttribute(
      "href",
      "/users/1/details?name=Carol&from=members&teamId=3&back=%2Fteams%2F3%2Fdetails",
    );
    expect(detailLinks[2]).toHaveAttribute(
      "href",
      "/users/2/details?name=Dave&from=members&teamId=3&back=%2Fteams%2F3%2Fdetails",
    );

    // The add-picker user pool was never fetched.
    expect(mockFetch.mock.calls.some(([u]) => typeof u === "string" && isPoolUrl(u))).toBe(false);
  });

  test("each member row's Feedback menu offers Provide and Ask links, returning here", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    await user.click(await screen.findByRole("button", { name: "Feedback actions for Carol" }));
    expect(
      await screen.findByRole("menuitem", { name: "Provide feedback for Carol" }),
    ).toHaveAttribute("href", `/feedback/new?subjectId=1&back=${encodeURIComponent("/teams/3/details")}`);
    expect(screen.getByRole("menuitem", { name: "Ask Carol for feedback" })).toHaveAttribute(
      "href",
      `/feedback/ask?providerId=1&back=${encodeURIComponent("/teams/3/details")}`,
    );
    // The drill-down item carries from=members + the team id so "Back to …" returns to this roster.
    expect(screen.getByRole("menuitem", { name: "Feedbacks with Carol" })).toHaveAttribute(
      "href",
      "/users/1/feedbacks?name=Carol&from=members&teamId=3&back=%2Fteams%2F3%2Fdetails",
    );
  });

  test("a disabled FEEDBACKS feature hides the per-row Feedback menu (v1.53.0)", async () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["FEEDBACKS"]));
    try {
      mockFetch.mockImplementation((url: string) => {
        if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
        if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
        if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
        return Promise.resolve(jsonResponse(404, {}));
      });
      renderTeamDetails(3);

      // The roster still renders in full…
      expect(await screen.findByText("Carol")).toBeInTheDocument();
      expect(screen.getByText("dave@example.com")).toBeInTheDocument();
      // …with no Feedback dropdown on any row.
      expect(screen.queryByRole("button", { name: /feedback actions for /i })).toBeNull();
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });

  test("the roster hides deactivated members by default; the Status filter shows them, marked (v4.24.0)", async () => {
    const roster = [...MEMBERS, { id: 13, name: "Ida Inactive", email: "ida@example.com", roles: [], deactivated: true }];
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(roster));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    expect(await screen.findByText("Carol")).toBeInTheDocument();
    expect(screen.queryByText("Ida Inactive")).toBeNull();
    expect(screen.getByText("Inactive people are hidden — change the Status filter to see them.")).toBeInTheDocument();
    expect(screen.getByText(`${MEMBERS.length} total`)).toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: /^Filters/ });
    if (toggle.getAttribute("aria-expanded") !== "true") await user.click(toggle);
    await user.click(screen.getByRole("combobox", { name: "Status" }));
    await user.click(await screen.findByRole("option", { name: "Inactive" }));

    const row = (await screen.findByText("Ida Inactive")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByText("Carol")).toBeNull();
    expect(screen.queryByText("Inactive people are hidden — change the Status filter to see them.")).toBeNull();
  });

  test("add picker never offers a deactivated person", async () => {
    const pool = [...ALL_USERS, { id: 12, name: "Dee Deactivated", email: "dee@example.com", roles: [], deactivated: true }];
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(pool));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    await screen.findByText("Carol");
    await user.click(screen.getByPlaceholderText("Pick a user"));
    const listbox = await screen.findByRole("listbox", { hidden: true });
    expect(within(listbox).getAllByRole("option", { hidden: true }).map((o) => o.textContent)).toEqual(["Erin"]);
  });

  test("add picker excludes current members and the manager, and PUTs the membership", async () => {
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PUT" && url === "/api/v1/teams/3/members/9") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    await screen.findByText("Carol");

    await user.click(screen.getByPlaceholderText("Pick a user"));
    // happy-dom marks the portaled dropdown as hidden, so query with hidden:true.
    const listbox = await screen.findByRole("listbox", { hidden: true });
    const optionLabels = within(listbox)
      .getAllByRole("option", { hidden: true })
      .map((o) => o.textContent);
    // Only "Erin" is offered: Carol/Dave are already members and Mona is the manager.
    expect(optionLabels).toEqual(["Erin"]);

    await user.click(within(listbox).getByText("Erin"));
    await user.click(screen.getByRole("button", { name: /^add$/i }));

    await waitFor(() => {
      const putCall = mockFetch.mock.calls.find(
        ([u, init]) =>
          (init as RequestInit | undefined)?.method === "PUT" && u === "/api/v1/teams/3/members/9",
      );
      expect(putCall).toBeDefined();
    });
  });

  test("remove asks for confirmation then DELETEs and drops the row", async () => {
    let membersCount = 0;
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "DELETE" && url === "/api/v1/teams/3/members/1") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) {
        membersCount++;
        return Promise.resolve(usersPage(membersCount === 1 ? MEMBERS : [MEMBERS[1]]));
      }
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    // Remove lives in the row's ⋯ menu (v3.4.0) — the accessible name is unchanged.
    await user.click(await screen.findByRole("button", { name: "More actions for Carol" }));
    await user.click(await screen.findByRole("menuitem", { name: /remove carol/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^remove$/i }));

    await waitFor(() =>
      // Scope to the table — after removal "Carol" may still exist in the add-picker pool.
      expect(within(screen.getByRole("table")).queryByText("Carol")).not.toBeInTheDocument(),
    );
    const deleteCall = mockFetch.mock.calls.find(
      ([u, init]) =>
        (init as RequestInit | undefined)?.method === "DELETE" && u === "/api/v1/teams/3/members/1",
    );
    expect(deleteCall).toBeDefined();
  });

  test("shows the empty state when the team has no members", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage([]));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    expect(await screen.findByText(/no members yet/i)).toBeInTheDocument();
  });

  test("surfaces an alert when adding a member fails", async () => {
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "PUT" && url === "/api/v1/teams/3/members/9") {
        return Promise.resolve(jsonResponse(400, { error: "bad_request", message: "nope" }));
      }
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    await screen.findByText("Carol");
    await user.click(screen.getByPlaceholderText("Pick a user"));
    const listbox = await screen.findByRole("listbox", { hidden: true });
    await user.click(within(listbox).getByText("Erin"));
    await user.click(screen.getByRole("button", { name: /^add$/i }));

    expect(await screen.findByText(/failed to add member/i)).toBeInTheDocument();
  });

  test("add member 403 shows the permission message", async () => {
    mockAddError(mockFetch, () => Promise.resolve(jsonResponse(403, { error: "forbidden" })));
    const user = userEvent.setup();
    renderTeamDetails(3);
    await addErin(user);
    expect(
      await screen.findByText("You don't have permission to modify this team."),
    ).toBeInTheDocument();
  });

  test("add member 404 shows the team-gone message", async () => {
    mockAddError(mockFetch, () => Promise.resolve(jsonResponse(404, { error: "not_found" })));
    const user = userEvent.setup();
    renderTeamDetails(3);
    await addErin(user);
    expect(await screen.findByText("Team no longer exists.")).toBeInTheDocument();
  });

  test("add member with an unexpected status shows the generic status message", async () => {
    mockAddError(mockFetch, () => Promise.resolve(jsonResponse(500, { error: "internal" })));
    const user = userEvent.setup();
    renderTeamDetails(3);
    await addErin(user);
    expect(await screen.findByText("Add failed (500)")).toBeInTheDocument();
  });

  test("add member network failure shows the connection message", async () => {
    mockAddError(mockFetch, () => Promise.reject(new Error("network down")));
    const user = userEvent.setup();
    renderTeamDetails(3);
    await addErin(user);
    expect(
      await screen.findByText("Add failed. Check your connection and try again."),
    ).toBeInTheDocument();
  });

  test("a 404 on the team shows the not-found alert", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(404, { error: "not_found" }));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);
    expect(await screen.findByText("Team not found.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to teams/i })).toBeInTheDocument();
  });

  test("a non-404 team error shows the generic load-failed alert with status", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(500, { error: "internal" }));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);
    expect(await screen.findByText(/failed to load team \(500\)/i)).toBeInTheDocument();
  });

  test("a members-list error shows an alert", async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(jsonResponse(500, { error: "internal" }));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);
    expect(await screen.findByText(/failed to load members/i)).toBeInTheDocument();
  });

  test("a remove failure shows an alert inside the modal and keeps it open", async () => {
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "DELETE" && url === "/api/v1/teams/3/members/1") {
        return Promise.resolve(jsonResponse(500, { error: "internal" }));
      }
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    // Remove lives in the row's ⋯ menu (v3.4.0) — the accessible name is unchanged.
    await user.click(await screen.findByRole("button", { name: "More actions for Carol" }));
    await user.click(await screen.findByRole("menuitem", { name: /remove carol/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^remove$/i }));

    expect(await within(dialog).findByText(/failed to remove member/i)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  test("the modal Cancel button is disabled while the remove is in flight", async () => {
    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "DELETE" && url === "/api/v1/teams/3/members/1") return new Promise(() => {});
      if (url === "/api/v1/teams/3") return Promise.resolve(jsonResponse(200, TEAM));
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    const user = userEvent.setup();
    renderTeamDetails(3);

    // Remove lives in the row's ⋯ menu (v3.4.0) — the accessible name is unchanged.
    await user.click(await screen.findByRole("button", { name: "More actions for Carol" }));
    await user.click(await screen.findByRole("menuitem", { name: /remove carol/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^remove$/i }));
    expect(within(dialog).getByRole("button", { name: /cancel/i })).toBeDisabled();
  });

  test("the Team KPIs link renders for a manager the server grants canManageKpis (v3.24.0)", async () => {
    localStorage.setItem(ROLE_KEY, "[]"); // a plain manager, not an admin/auditor
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") {
        return Promise.resolve(jsonResponse(200, { ...TEAM, canManageKpis: true }));
      }
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    const link = await screen.findByRole("link", { name: "Team KPIs" });
    expect(link).toHaveAttribute("href", `/teams/3/kpis?from=team&back=${encodeURIComponent("/teams/3/details")}`);
  });

  test("the Team KPIs link renders for an HR auditor who does not manage the team (v3.24.0)", async () => {
    localStorage.setItem(ROLE_KEY, JSON.stringify(["HR"]));
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") {
        return Promise.resolve(jsonResponse(200, { ...TEAM, canManageKpis: false }));
      }
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    const link = await screen.findByRole("link", { name: "Team KPIs" });
    expect(link).toHaveAttribute("href", `/teams/3/kpis?from=team&back=${encodeURIComponent("/teams/3/details")}`);
  });

  test("no Team KPIs link for a plain member who neither manages the team nor audits (v3.24.0)", async () => {
    localStorage.setItem(ROLE_KEY, "[]");
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") {
        return Promise.resolve(jsonResponse(200, { ...TEAM, canManageKpis: false }));
      }
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    await screen.findByText("Carol");
    expect(screen.queryByRole("link", { name: "Team KPIs" })).not.toBeInTheDocument();
  });
  test("every viewer gets a History button linking to the team's history page (v4.17.0)", async () => {
    localStorage.setItem(ROLE_KEY, "[]"); // a plain member: no KPIs link, but History is open to all
    mockFetch.mockImplementation((url: string) => {
      if (url === "/api/v1/teams/3") {
        return Promise.resolve(jsonResponse(200, { ...TEAM, canManageKpis: false }));
      }
      if (isMembersUrl(url)) return Promise.resolve(usersPage(MEMBERS));
      if (isPoolUrl(url)) return Promise.resolve(usersPage(ALL_USERS));
      return Promise.resolve(jsonResponse(404, {}));
    });
    renderTeamDetails(3);

    const link = await screen.findByRole("link", { name: "History" });
    // The page's own URL rides along, so History's Back returns here with the origin intact.
    expect(link).toHaveAttribute("href", `/teams/3/history?back=${encodeURIComponent("/teams/3/details")}`);
    expect(screen.queryByRole("link", { name: "Team KPIs" })).not.toBeInTheDocument();
  });
});
