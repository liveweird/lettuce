import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { renderWithProviders, screen, waitFor } from "../test/render";
import { TourContext } from "../components/tourSupport";
import OneOnOnes from "./OneOnOnes";
import { jsonResponse } from "../test/http";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

type FetchMock = ReturnType<typeof vi.fn>;

const EMPTY_PAGE = { items: [], page: 1, pageSize: 20, total: 0 };

function stubFetch(mockFetch: FetchMock, { isManager }: { isManager: boolean }) {
  mockFetch.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/v1/teams?")) {
      return Promise.resolve(jsonResponse(200, { ...EMPTY_PAGE, total: isManager ? 1 : 0 }));
    }
    return Promise.resolve(jsonResponse(200, EMPTY_PAGE));
  });
}

// The page's header now always renders a TutorialButton (useTour()), so every render needs a
// TourContext — a no-op startTutorial by default; the launcher test below supplies a spy (the
// Performance.test.tsx idiom).
function renderOneOnOnes(
  route = "/one-on-ones",
  startTutorial: (id: string) => void = () => {},
) {
  return renderWithProviders(
    <TourContext.Provider value={{ startTour: () => {}, startTutorial, launchTutorial: () => {} }}>
      <OneOnOnes />
    </TourContext.Provider>,
    { route },
  );
}

describe("OneOnOnes page", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem("lettuce.auth.token", "fake-token");
    localStorage.setItem("lettuce.auth.roles", "[]");
    localStorage.setItem("lettuce.auth.userId", "7");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("a non-manager sees the subordinate and Open action items tabs and no create button", async () => {
    stubFetch(mockFetch, { isManager: false });
    renderOneOnOnes();

    expect(await screen.findByRole("tab", { name: "I'm a subordinate" })).toBeInTheDocument();
    await waitFor(() =>
      expect(mockFetch.mock.calls.some(([u]) => String(u).includes("/api/v1/teams?"))).toBe(true),
    );
    expect(screen.queryByRole("tab", { name: "I'm a manager" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "My subordinate's a manager" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Open action items" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New 1:1" })).toBeNull();
  });

  test("a non-manager's ?tab=action-items opens their open items, both sides of their 1:1s", async () => {
    stubFetch(mockFetch, { isManager: false });
    renderOneOnOnes("/one-on-ones?tab=action-items&with=8");

    const tab = await screen.findByRole("tab", { name: "Open action items" });
    expect(tab).toHaveAttribute("aria-selected", "true");
    await waitFor(() =>
      expect(
        mockFetch.mock.calls.some(([u]) => /\/api\/v1\/one-on-ones\/action-items\?.*view=both/.test(String(u))),
      ).toBe(true),
    );
  });

  test("a non-manager's manager-only tab in the URL falls back to the subordinate tab", async () => {
    stubFetch(mockFetch, { isManager: false });
    renderOneOnOnes("/one-on-ones?tab=team");

    const own = await screen.findByRole("tab", { name: "I'm a subordinate" });
    await waitFor(() =>
      expect(mockFetch.mock.calls.some(([u]) => String(u).includes("/api/v1/teams?"))).toBe(true),
    );
    expect(own).toHaveAttribute("aria-selected", "true");
  });

  test("a manager gets the Open action items tab, which queries the cross-report list", async () => {
    stubFetch(mockFetch, { isManager: true });
    renderOneOnOnes();

    const tab = await screen.findByRole("tab", { name: "Open action items" });
    await userEvent.click(tab);
    expect(tab).toHaveAttribute("aria-selected", "true");
    await waitFor(() =>
      expect(
        mockFetch.mock.calls.some(([u]) =>
          String(u).startsWith("/api/v1/one-on-ones/action-items?page=1&pageSize=20&sort=dueDate"),
        ),
      ).toBe(true),
    );
  });

  test("a manager sees all three tabs, the create button, and can switch tabs", async () => {
    stubFetch(mockFetch, { isManager: true });
    renderOneOnOnes();

    expect(await screen.findByRole("tab", { name: "I'm a manager" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My subordinate's a manager" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New 1:1" })).toHaveAttribute(
      "href",
      "/one-on-ones/new?cancel=%2Fone-on-ones",
    );

    // The default view queries view=own; switching tabs queries view=managed.
    await waitFor(() =>
      expect(
        mockFetch.mock.calls.some(([u]) => String(u).includes("/api/v1/one-on-ones?view=own")),
      ).toBe(true),
    );
    await userEvent.click(screen.getByRole("tab", { name: "I'm a manager" }));
    await waitFor(() =>
      expect(
        mockFetch.mock.calls.some(([u]) => String(u).includes("/api/v1/one-on-ones?view=managed")),
      ).toBe(true),
    );
  });

  test("the tutorial launcher starts the 1:1 meetings tutorial via useTour", async () => {
    stubFetch(mockFetch, { isManager: false });
    const startTutorial = vi.fn();
    const user = userEvent.setup();
    renderOneOnOnes("/one-on-ones", startTutorial);

    const launcher = await screen.findByRole("button", { name: "How 1:1 meetings work" });
    await user.click(launcher);

    expect(startTutorial).toHaveBeenCalledWith("oneOnOnes");
  });

  test("a disabled ONE_ON_ONES feature redirects the page to / (v1.53.0)", async () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["ONE_ON_ONES"]));
    try {
      stubFetch(mockFetch, { isManager: true });
      renderWithProviders(
        <>
          <OneOnOnes />
          <LocationProbe />
        </>,
        { route: "/one-on-ones" },
      );

      await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/));
      expect(screen.queryByRole("tab", { name: "I'm a subordinate" })).toBeNull();
      expect(screen.queryByRole("link", { name: "New 1:1" })).toBeNull();
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });
});
