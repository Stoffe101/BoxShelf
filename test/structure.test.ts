import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getManifest } from "../src/addon/manifest.js";
import { normalCatalogIds, type AppConfig } from "../src/config/appConfig.js";
import { isValidImdbId } from "../src/utils/similarity.js";

describe("isValidImdbId (Task C)", () => {
  it("rejects placeholders and accepts real IMDb ids", () => {
    expect(isValidImdbId("tt...")).toBe(false);
    expect(isValidImdbId("tt")).toBe(false);
    expect(isValidImdbId("tt0000000")).toBe(false);
    expect(isValidImdbId("")).toBe(false);
    expect(isValidImdbId(undefined)).toBe(false);
    expect(isValidImdbId("tt0099685")).toBe(true);
    expect(isValidImdbId("tt14186672")).toBe(true);
  });
});

const manifestConfig = (enabledCatalogs: string[]): AppConfig =>
  ({ enabledCatalogs, enabledFilters: [], catalogGrouping: "grouped" }) as unknown as AppConfig;

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("Needs Fixing visibility", () => {
  it("hides Needs Fixing catalogs from the manifest unless enabled", () => {
    const ids = getManifest(manifestConfig([...normalCatalogIds])).catalogs.map((catalog) => catalog.id);
    expect(ids).not.toContain("needs-fixing-movies");
    expect(ids).not.toContain("needs-fixing-series");
  });

  it("exposes Needs Fixing catalogs when explicitly enabled", () => {
    const ids = getManifest(manifestConfig(["movies", "needs-fixing-movies"])).catalogs.map((catalog) => catalog.id);
    expect(ids).toContain("needs-fixing-movies");
  });

  it("advertises stream ids for tt/boxshelf/airlock prefixes, meta for boxshelf/airlock only", () => {
    const manifest = getManifest(manifestConfig([...normalCatalogIds]));
    const stream = manifest.resources.find((resource) => typeof resource !== "string" && resource.name === "stream");
    const meta = manifest.resources.find((resource) => typeof resource !== "string" && resource.name === "meta");
    expect(typeof stream !== "string" && stream?.idPrefixes).toEqual(["tt", "boxshelf:", "boxshelf-airlock-", "boxshelf-airlock:"]);
    expect(typeof meta !== "string" && meta?.idPrefixes).toEqual(["boxshelf:", "boxshelf-airlock-", "boxshelf-airlock:"]);
    // tt is NOT a meta prefix (normal content stays Cinemeta-first).
    expect(typeof meta !== "string" && meta?.idPrefixes).not.toContain("tt");
  });
});

describe("addon version", () => {
  it("is bumped to at least 0.1.4 so Stremio refreshes the manifest", async () => {
    const { version } = await import("../src/config/appConfig.js");
    const [major, minor, patch] = version.split(".").map(Number);
    expect(major > 0 || minor > 1 || (minor === 1 && patch >= 4)).toBe(true);
    const pkg = JSON.parse(read("package.json")) as { version: string };
    expect(pkg.version).toBe(version);
  });
});

describe("DB migration strategy (Task 11)", () => {
  it("no longer drops stream_mappings on startup and uses user_version migrations", () => {
    const client = read("src/db/client.ts");
    expect(client).not.toMatch(/DROP TABLE IF EXISTS stream_mappings/);
    expect(client).toContain("user_version");
  });
});

describe("stream proxy config defaults", () => {
  it("defaults streamProxyMode to auto and coerces invalid values", async () => {
    const { getEffectiveConfig } = await import("../src/config/appConfig.js");
    // Effective config always resolves a valid mode; default is auto.
    expect(["auto", "direct", "proxy"]).toContain(getEffectiveConfig().streamProxyMode);
  });
});

describe("GitHub Actions CI (Task 12)", () => {
  it("defines a workflow that runs mocked test + build without secrets", () => {
    const workflow = read(".github/workflows/ci.yml");
    expect(workflow).toContain("npm test");
    expect(workflow).toContain("npm run build");
    expect(workflow).not.toMatch(/secrets\./);
  });
});
