import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

describe("media logger", () => {
  it("prefixes [media] and logs at info by default", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    logMediaEvent("hls_served", { episodeId: "ep-1", rendition: "0" });

    expect(info).toHaveBeenCalledWith(
      '[media] {"event":"hls_served","episodeId":"ep-1","rendition":"0"}',
    );
    info.mockRestore();
  });

  it("routes level:error to console.error", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logMediaEvent("hls_upstream_error", { episodeId: "ep-1", level: "error" });

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('"event":"hls_upstream_error"');
    error.mockRestore();
  });
});
