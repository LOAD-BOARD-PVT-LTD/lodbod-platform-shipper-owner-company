import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geoCache, makeGeoKey, reverseGeocodeBatch } from "@/core/cache/geoCache";

describe("geoCache & reverseGeocodeBatch", () => {
  const originalDriver = process.env.BACKEND_DRIVER;
  const originalOsmUrl = process.env.OSM_REVERSE_GEOCODE_URL;

  beforeEach(() => {
    geoCache.clear();
    process.env.BACKEND_DRIVER = "mock";
    delete process.env.OSM_REVERSE_GEOCODE_URL;
  });

  afterEach(() => {
    geoCache.clear();
    process.env.BACKEND_DRIVER = originalDriver;
    if (originalOsmUrl) {
      process.env.OSM_REVERSE_GEOCODE_URL = originalOsmUrl;
    } else {
      delete process.env.OSM_REVERSE_GEOCODE_URL;
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rounds coordinates to 5 decimal places in makeGeoKey", () => {
    expect(makeGeoKey(27.671041234, 85.30742289)).toBe("27.67104,85.30742");
    expect(makeGeoKey(27.6710449, 85.3074249)).toBe("27.67104,85.30742");
    expect(makeGeoKey(27.7, 85.3)).toBe("27.70000,85.30000");
  });

  it("deduplicates batch requests sharing the same 5-decimal key and uses cache hits", async () => {
    process.env.BACKEND_DRIVER = "rust";
    process.env.OSM_REVERSE_GEOCODE_URL = "https://osm.lodbod.test/reverse";

    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      return new Response(
        JSON.stringify({ display_name: `Resolved: ${new URL(url).searchParams.get("lat")}` }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const firstBatch = await reverseGeocodeBatch([
      { lat: 27.6710411, lng: 85.3074211 },
      { lat: 27.6710449, lng: 85.3074249 }, // Rounds to same 5-decimal key
      { lat: Number.NaN, lng: 85.3 }, // Filtered out
      { lat: 27.0104, lng: 84.8777 },
    ]);

    expect(firstBatch).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(geoCache.size()).toBe(2);

    // Second batch hits cache with zero upstream calls
    const secondBatch = await reverseGeocodeBatch([
      { lat: 27.6710419, lng: 85.3074221 },
      { lat: 27.0104, lng: 84.8777 },
    ]);
    expect(secondBatch).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("enforces maxSize (5,000) with LRU eviction", () => {
    geoCache.set("k-oldest", "Oldest Place");
    geoCache.set("k-hot", "Hot Place");

    // Access k-hot so k-oldest is the least recently used
    expect(geoCache.get("k-hot")).toBe("Hot Place");

    for (let i = 0; i < 5_002; i++) {
      geoCache.set(`k-${i}`, `Label ${i}`);
    }

    expect(geoCache.size()).toBe(5_000);
    expect(geoCache.get("k-oldest")).toBeNull();
    // k-hot was touched after k-oldest, then 5002 entries were added (> 5000 total capacity),
    // wait: k-hot + 5002 = 5003 > 5000, so let's verify k-4999 is retained while size stays 5,000
    expect(geoCache.get("k-4999")).toBe("Label 4999");

    // Explicit LRU preservation check at exact boundary:
    geoCache.clear();
    for (let i = 0; i < 5_000; i++) {
      geoCache.set(`b-${i}`, `Val ${i}`);
    }
    // Touch b-0 so b-1 becomes the oldest LRU
    expect(geoCache.get("b-0")).toBe("Val 0");
    geoCache.set("b-new", "Val New");

    expect(geoCache.size()).toBe(5_000);
    expect(geoCache.get("b-1")).toBeNull();
    expect(geoCache.get("b-0")).toBe("Val 0");
    expect(geoCache.get("b-new")).toBe("Val New");
  });
});
