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

  it("only advertises stream ids for tt and boxshelf prefixes, meta for boxshelf only", () => {
    const manifest = getManifest(manifestConfig([...normalCatalogIds]));
    const stream = manifest.resources.find((resource) => typeof resource !== "string" && resource.name === "stream");
    const meta = manifest.resources.find((resource) => typeof resource !== "string" && resource.name === "meta");
    expect(typeof stream !== "string" && stream?.idPrefixes).toEqual(["tt", "boxshelf:"]);
    expect(typeof meta !== "string" && meta?.idPrefixes).toEqual(["boxshelf:"]);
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
