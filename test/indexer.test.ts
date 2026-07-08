import { describe, expect, it } from "vitest";
import { allFilterTags, normalCatalogIds, version } from "../src/config/appConfig.js";
import { getEntries, mergeDuplicateMediaEntries, replaceIndex } from "../src/db/cache.js";
import { torboxFixture } from "../src/fixtures/torboxFixture.js";
import { buildEntries } from "../src/services/indexer.js";
import type { AppConfig } from "../src/config/appConfig.js";
import type { NormalizedTorBoxItem } from "../src/types/domain.js";

const gb = (value: number) => Math.round(value * 1024 * 1024 * 1024);

const testConfig: AppConfig = {
  configVersion: version,
  sources: { torrents: true, usenet: true },
  mode: "fixture",
  metadata: { cinemetaFirst: true, tmdbHelper: false, tmdbAuthMode: "auto", boxshelfMetaForUnmatchedOnly: true },
  enabledCatalogs: [...normalCatalogIds],
  enabledFilters: [...allFilterTags],
  matching: { minimumConfidence: 0.58, resolverStrictness: "balanced", showLowConfidenceInNormalCatalogs: false, unmatchedOnlyInNeedsFixing: true },
  indexing: { minimumVideoFileSizeMb: 150, ignoreSamplesExtras: true, showIgnoredInDebug: true },
  streamDisplay: {
    compact: true,
    showIcons: true,
    showRawReleaseName: false,
    showFileSize: true,
    showAudio: true,
    showCodec: true,
    showSource: true,
    showCachedStatus: true,
    showReleaseGroup: false,
    showLanguageTags: true,
    deduplicateIdenticalStreams: true,
    sortMode: "best"
  },
  catalogGrouping: "grouped",
  cacheTtlMinutes: 60
};

const item = (rawName: string, files: Array<{ fileId: string; fileName: string; fileSize?: number }>): NormalizedTorBoxItem => ({
  torboxItemId: rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  source: "torrent",
  rawName,
  addedAt: "2026-07-07T12:00:00Z",
  size: files.reduce((total, file) => total + (file.fileSize ?? 0), 0),
  status: "downloaded",
  cached: true,
  ready: true,
  playable: true,
  tags: [],
  files
});

describe("buildEntries", () => {
  it("splits the Harry Potter fixture into separate movie entries", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const hpEntries = entries.filter((entry) => entry.rawName.startsWith("Harry Potter Complete Collection"));
    expect(hpEntries).toHaveLength(8);
    expect(hpEntries[0]?.title).toContain("Harry Potter");
    expect(hpEntries.map((entry) => entry.id)).toContain("tt0241527");
  });

  it("turns Gilmore Girls into a series entry with episodes", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const gilmore = entries.find((entry) => entry.title === "Gilmore Girls");
    expect(gilmore?.type).toBe("series");
    expect(gilmore?.id).toBe("tt0238784");
    expect(gilmore?.videos?.[7]?.id).toBe("tt0238784:5:8");
    expect(gilmore?.videos).toHaveLength(22);
  });

  it("matches messy real-world show releases to Cinemeta IMDb series IDs", async () => {
    const entries = await buildEntries([
      item("Rick and Morty S08 1080p AMZN WEB-DL HD MA51264 BTN", [
        { fileId: "ram-s08e01", fileName: "Rick.and.Morty.S08E01.1080p.AMZN.WEB-DL.DTS-HD.MA.5.1.BTN.mkv", fileSize: gb(1.4) }
      ]),
      item("The Mentalist S02 1080p AMZN WEB-DL ViSUM", [
        { fileId: "mentalist-s02e01", fileName: "The.Mentalist.S02E01.1080p.AMZN.WEB-DL.ViSUM.mkv", fileSize: gb(2.1) }
      ]),
      item("Fleabag1080i HD MA 2 0 PMp", [{ fileId: "fleabag-file", fileName: "Fleabag1080i.HD.MA.2.0.PMp.mkv", fileSize: gb(3.2) }]),
      item("Landman S01 1080p WEB-DL", [{ fileId: "landman-e01", fileName: "Bordure.mkv", fileSize: gb(2.5) }])
    ], testConfig);

    expect(entries.find((entry) => entry.id === "tt2861424")?.type).toBe("series");
    expect(entries.find((entry) => entry.id === "tt1196946")?.type).toBe("series");
    expect(entries.find((entry) => entry.id === "tt5687612")?.type).toBe("series");
    expect(entries.find((entry) => entry.id === "tt14186672")?.type).toBe("series");
    expect(entries.every((entry) => !entry.needsFixing)).toBe(true);
  });

  it("prefers a Show.SxxEyy basename over a redacted/hash parent (single-word show)", async () => {
    const entries = await buildEntries([
      item("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6", [
        { fileId: "landman-e03", fileName: "Landman.S01E03.Sur.le.seuil.de.lenfer.MULTi.1080p.BluRay.REMUX.AVC.TrueHD.5.1-ANGERFIST007.mkv", fileSize: gb(6) }
      ])
    ], testConfig);
    const landman = entries.find((entry) => entry.id === "tt14186672");
    expect(landman?.type).toBe("series");
    expect(landman?.diagnostics?.titleSource).toBe("file");
    expect(landman?.needsFixing).toBe(false);
  });

  it("uses parent season-pack context for episode-title-only files", async () => {
    const entries = await buildEntries([
      item("The Bear S03 1080p DSNP HDR10Plus WEB-DL DDP5.1 H.264", [
        { fileId: "bear-caramel", fileName: "Caramel.mkv", fileSize: gb(1.8) },
        { fileId: "bear-focaccia", fileName: "Focaccia.mkv", fileSize: gb(1.8) },
        { fileId: "bear-raspberries", fileName: "Raspberries.mkv", fileSize: gb(1.8) }
      ])
    ], testConfig);

    const bear = entries.find((entry) => entry.id === "tt14452776");
    expect(bear?.title).toBe("The Bear");
    expect(bear?.type).toBe("series");
    expect(bear?.videos?.map((video) => video.id)).toEqual(["tt14452776:3:1", "tt14452776:3:2", "tt14452776:3:3"]);
    expect(bear?.diagnostics?.inferredEpisodeOrder).toBe(true);
  });

  it("matches Game of Thrones season packs and file-basename episodes to one Cinemeta show ID", async () => {
    const entries = await buildEntries([
      item("Game of Thrones The Complete Seasons 1-8 1080p BluRay", [
        { fileId: "got-s08e01", fileName: "Game.of.Thrones.S08E01.1080p.BluRay.x265-HYPERION.mkv", fileSize: gb(3) },
        { fileId: "got-s08e02", fileName: "Game.of.Thrones.S08E02.1080p.BluRay.x265-HYPERION.mkv", fileSize: gb(3) }
      ]),
      item("redacted-parent-folder", [{ fileId: "got-s07e01", fileName: "random/Game.of.Thrones.S07E01.2160p.WEB-DL.DDP5.1.Atmos-FLUX.mkv", fileSize: gb(7) }])
    ], testConfig);
    const merged = mergeDuplicateMediaEntries(entries);
    const got = merged.entries.find((entry) => entry.id === "tt0944947");
    expect(got?.type).toBe("series");
    expect(got?.videos?.map((video) => video.id)).toEqual(expect.arrayContaining(["tt0944947:7:1", "tt0944947:8:1", "tt0944947:8:2"]));
    expect(got?.streamMappings).toHaveLength(3);
  });

  it("ignores software carousel videos, samples, trailers, and extras", async () => {
    const entries = await buildEntries([
      item("Adobe Photoshop Installer", [
        { fileId: "carousel", fileName: "setup/resources/carousel/intro.mp4", fileSize: gb(0.02) },
        { fileId: "sample", fileName: "sample.mkv", fileSize: gb(0.05) },
        { fileId: "trailer", fileName: "trailer.mkv", fileSize: gb(0.08) },
        { fileId: "extra", fileName: "behind.the.scenes.mkv", fileSize: gb(0.1) }
      ])
    ], testConfig);
    expect(entries).toHaveLength(0);
  });

  it("matches obvious parsed movies to Cinemeta IMDb IDs without requiring TMDB", async () => {
    const entries = await buildEntries([
      item("Avengers Infinity War 2018", [{ fileId: "avengers", fileName: "Avengers.Infinity.War.2018.1080p.BluRay.x264-FGT.mkv", fileSize: gb(12) }]),
      item("Captain America The First Avenger 2011", [{ fileId: "cap", fileName: "Captain.America.The.First.Avenger.2011.1080p.BluRay.mkv", fileSize: gb(9) }]),
      item("Rush Hour 1998", [{ fileId: "rush", fileName: "Rush.Hour.1998.1080p.WEB-DL.RARBG.mkv", fileSize: gb(5) }]),
      item("random folder", [{ fileId: "white", fileName: "Agkzko4bq04totwcg.White.Chicks.2004.1080p.WEB-DL.mkv", fileSize: gb(6) }]),
      item("Secret Obsession 2019", [{ fileId: "secret", fileName: "Secret.Obsession.2019.1080p.NF.WEB-DL.mkv", fileSize: gb(4) }]),
      item("Shot Caller 2017", [{ fileId: "shot", fileName: "Shot.Caller.2017.1080p.BluRay.x264-YTS.mkv", fileSize: gb(7) }]),
      item("Goodfellas 1990", [{ fileId: "goodfellas", fileName: "Goodfellas.1990.1080p.BluRay.x264-FraMeSToR.mkv", fileSize: gb(14) }]),
      item("Office Space 1999", [{ fileId: "office", fileName: "Office.Space.1999.1080p.BluRay.mkv", fileSize: gb(5) }]),
      item("Anchorman The Legend of Ron Burgundy 2004", [{ fileId: "anchorman", fileName: "Anchorman.The.Legend.of.Ron.Burgundy.2004.1080p.BluRay.mkv", fileSize: gb(6) }]),
      item("Shutter Island 2010", [{ fileId: "shutter", fileName: "Shutter.Island.2010.1080p.BluRay.mkv", fileSize: gb(10) }]),
      item("21 Jump Street 2012", [{ fileId: "jump", fileName: "21.Jump.Street.2012.1080p.BluRay.mkv", fileSize: gb(6) }]),
      item("Shrek 2 2004", [{ fileId: "shrek2", fileName: "Shrek.2.2004.1080p.BluRay.mkv", fileSize: gb(5) }]),
      item("Shrek The Third 2007", [{ fileId: "shrek3", fileName: "Shrek.the.Third.2007.1080p.BluRay.mkv", fileSize: gb(5) }]),
      item("The Emperor's New Groove 2000", [{ fileId: "emperor", fileName: "The.Emperor's.New.Groove.2000.1080p.BluRay.mkv", fileSize: gb(5) }]),
      item("Ted Kira Ted Kira 2012", [{ fileId: "ted", fileName: "Ted.Kira.Ted.Kira.2012.1080p.BluRay.mkv", fileSize: gb(6) }]),
      item("Bohemian Rhapsody 2018", [{ fileId: "bohemian", fileName: "Bohemian.Rhapsody.2018.1080p.BluRay.x264-FLUX.mkv", fileSize: gb(9) }])
    ], testConfig);

    expect(entries.map((entry) => entry.id)).toEqual(
      expect.arrayContaining([
        "tt4154756",
        "tt0458339",
        "tt0120812",
        "tt0381707",
        "tt9419834",
        "tt4633690",
        "tt0099685",
        "tt0151804",
        "tt0357413",
        "tt1130884",
        "tt1232829",
        "tt0298148",
        "tt0413267",
        "tt0120917",
        "tt1637725",
        "tt1727824"
      ])
    );
    expect(entries.every((entry) => entry.type === "movie" && !entry.needsFixing)).toBe(true);
    expect(entries.find((entry) => entry.id === "tt0381707")?.diagnostics?.titleSource).toBe("file");
  });

  it("splits trilogy collection packs into individual movie IDs from file names", async () => {
    const entries = await buildEntries([
      item("Back to the Future Trilogy 1985 1989 1990 1080p BluRay", [
        { fileId: "bttf1", fileName: "Back.to.the.Future.1985.1080p.BluRay.mkv", fileSize: gb(8) },
        { fileId: "bttf2", fileName: "Back.to.the.Future.Part.II.1989.1080p.BluRay.mkv", fileSize: gb(8) },
        { fileId: "bttf3", fileName: "Back.to.the.Future.Part.III.1990.1080p.BluRay.mkv", fileSize: gb(8) }
      ])
    ], testConfig);

    expect(entries.map((entry) => entry.id)).toEqual(["tt0088763", "tt0096874", "tt0099088"]);
  });

  it("merges duplicate movie downloads into one IMDb entry with multiple streams", async () => {
    const entries = await buildEntries([
      item("Goodfellas 1990 1080p", [{ fileId: "goodfellas-1080p", fileName: "Goodfellas.1990.1080p.BluRay.mkv", fileSize: gb(10) }]),
      item("Goodfellas 1990 2160p REMUX", [{ fileId: "goodfellas-4k", fileName: "Goodfellas.1990.2160p.BluRay.REMUX.mkv", fileSize: gb(64) }])
    ], testConfig);
    const merged = mergeDuplicateMediaEntries(entries);
    const goodfellas = merged.entries.find((entry) => entry.id === "tt0099685");
    expect(merged.entries).toHaveLength(1);
    expect(goodfellas?.streamMappings).toHaveLength(2);
  });

  it("merges duplicate movie IMDb entries without losing stream mappings", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const movie = entries.find((entry) => entry.id === "tt0241527");
    expect(movie).toBeTruthy();
    const duplicate = {
      ...movie!,
      torboxItemId: "duplicate-hp",
      rawName: "Duplicate Harry Potter copy",
      streamMappings: [
        {
          ...movie!.streamMappings[0]!,
          torboxItemId: "duplicate-hp",
          fileId: "duplicate-file",
          fileName: "Duplicate Harry Potter.mkv"
        }
      ]
    };

    const merged = mergeDuplicateMediaEntries([movie!, duplicate]);
    expect(merged.entries).toHaveLength(1);
    expect(merged.duplicateReports[0]?.id).toBe("tt0241527");
    expect(merged.entries[0]?.streamMappings).toHaveLength(2);
  });

  it("merges duplicate series show entries and keeps episode stream mappings", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const gilmore = entries.find((entry) => entry.id === "tt0238784");
    expect(gilmore).toBeTruthy();
    const duplicate = {
      ...gilmore!,
      torboxItemId: "duplicate-gilmore",
      rawName: "Duplicate Gilmore Girls season pack",
      videos: gilmore!.videos?.slice(0, 2).map((video) => ({ ...video, fileId: `dup-${video.fileId}` })),
      streamMappings: gilmore!.streamMappings.slice(0, 2).map((mapping) => ({
        ...mapping,
        torboxItemId: "duplicate-gilmore",
        fileId: `dup-${mapping.fileId}`,
        fileName: `Duplicate ${mapping.fileName}`
      }))
    };

    const merged = mergeDuplicateMediaEntries([gilmore!, duplicate]);
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]?.id).toBe("tt0238784");
    expect(merged.entries[0]?.streamMappings.length).toBeGreaterThan(gilmore!.streamMappings.length);
  });

  it("keeps collection pack movies as unique IMDb media entries after merge", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const hpEntries = entries.filter((entry) => entry.rawName.startsWith("Harry Potter Complete Collection"));
    const merged = mergeDuplicateMediaEntries(hpEntries);
    expect(merged.entries).toHaveLength(8);
    expect(new Set(merged.entries.map((entry) => entry.id)).size).toBe(8);
  });

  it("replaceIndex is idempotent when duplicate media IDs are present", async () => {
    const entries = await buildEntries(torboxFixture, testConfig);
    const firstMovie = entries.find((entry) => entry.id === "tt0241527");
    expect(firstMovie).toBeTruthy();
    const duplicate = {
      ...firstMovie!,
      torboxItemId: "fixture-duplicate-hp",
      rawName: "Duplicate fixture Harry Potter",
      streamMappings: [
        {
          ...firstMovie!.streamMappings[0]!,
          torboxItemId: "fixture-duplicate-hp",
          fileId: "fixture-duplicate-file",
          fileName: "Duplicate fixture Harry Potter.mkv"
        }
      ]
    };

    replaceIndex(torboxFixture, [...entries, duplicate]);
    replaceIndex(torboxFixture, [...entries, duplicate]);

    const indexed = getEntries();
    expect(indexed.filter((entry) => entry.id === "tt0241527")).toHaveLength(1);
    expect(indexed.find((entry) => entry.id === "tt0241527")?.streamMappings.length).toBe(2);
  });

  it("hides Needs Fixing catalogs from default catalog configuration", () => {
    expect(normalCatalogIds).not.toContain("needs-fixing-movies");
    expect(normalCatalogIds).not.toContain("needs-fixing-series");
  });
});
