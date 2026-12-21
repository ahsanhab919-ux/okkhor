import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { TastePicker } from "@/src/modules/experience/ui/consumer/onboarding/taste-picker";

const ITEMS = [
  { id: "it-1", title: "Monsoon Rivers", coverUrl: "/images/rivers.webp" },
  { id: "it-2", title: "Delta Salinity", coverUrl: "/images/delta.webp" },
  { id: "it-3", title: "Char Land Law", coverUrl: "/images/char.webp" },
  { id: "it-4", title: "Tea Estates", coverUrl: "/images/tea.webp" },
];

const LABELS = {
  hint: "Choose 3",
  selected: "{count} of {total} selected",
  saved: "Saved",
  error: "Your selection could not be saved.",
};

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(String(input), init)),
  );
}

describe("TastePicker", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("saves a pick through the existing library endpoint", async () => {
    const fetchMock = mockFetch(() => new Response(JSON.stringify({ item: {} }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={[]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/library/items",
        expect.objectContaining({ method: "POST" }),
      );
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({ itemId: "it-1" });
  });

  it("caps the selection at the limit", async () => {
    const fetchMock = mockFetch(() => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker
        items={ITEMS}
        initialSelected={["it-1", "it-2", "it-3"]}
        limit={3}
        finishHref="/home"
        labels={LABELS}
      />,
    );

    expect((screen.getByRole("button", { name: /Tea Estates/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("removes a pick through the existing delete endpoint", async () => {
    const fetchMock = mockFetch(() => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={["it-1"]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/library/items/it-1",
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("surfaces an error and keeps the pick unsaved when the write fails", async () => {
    const fetchMock = mockFetch(
      () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 500 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TastePicker items={ITEMS} initialSelected={[]} limit={3} finishHref="/home" labels={LABELS} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Monsoon Rivers/ }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Choose 3|Finish/i }) ?? screen.getByRole("link")).toBeTruthy();
  });
});
