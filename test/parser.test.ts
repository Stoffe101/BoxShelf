import { describe, expect, it } from "vitest";
import { isHashLikeName, isJunkTitle, parseRelease, safeDecode } from "../src/parser/releaseParser.js";

describe("parseRelease", () => {
  it("detects collection quality tags", () => {
    const parsed = parseRelease("Harry Potter Complete Collection 2001-2011 MULTi 1080p BluRay REMUX VC-1-AVC-GLaDOS");
    expect(parsed.isCollection).toBe(true);
    expect(parsed.tags).toContain("Collection");
    expect(parsed.qualityTags).toContain("1080p");
    expect(parsed.qualityTags).toContain("REMUX");
  });

  it("detects season and episode info", () => {
    const parsed = parseRelease("The Bear S05E08 1080p WEB-DL DDP5.1 H.264");
    expect(parsed.typeHint).toBe("series");
    expect(parsed.season).toBe(5);
    expect(parsed.episode).toBe(8);
    expect(parsed.sourceTags).toContain("WEB-DL");
  });

  it.each([
    ["Gilmore Girls 2 0 TrollHD", "Gilmore Girls"],
    ["Rick and Morty HD MA51264 BTN", "Rick and Morty"],
    ["The Mentalist AMZN ViSUM", "The Mentalist"],
    ["Fleabag1080i HD MA 2 0 PMp", "Fleabag"]
  ])("cleans release noise from %s", (raw, expected) => {
    const parsed = parseRelease(raw);
    expect(parsed.cleanTitle).toBe(expected);
    expect(parsed.titleCandidates).toContain(expected);
  });

  describe("safeDecode (percent-encoding)", () => {
    it("decodes encoded spaces and brackets", () => {
      expect(safeDecode("Gra%20o%20tron")).toBe("Gra o tron");
      expect(safeDecode("%5B10Bit%20DV-HDR%20QHD%5D")).toBe("[10Bit DV-HDR QHD]");
    });
    it("does not throw on malformed percent input", () => {
      expect(() => safeDecode("100%off %ZZ %")).not.toThrow();
      expect(safeDecode("Gra%20o%tron")).toContain("Gra o");
    });
  });

  it("parses a percent-encoded show name without the '20' artifact", () => {
    const parsed = parseRelease("Gra%20o%20tron_S06E04%20%5B10Bit%20DV-HDR%20QHD%5D");
    expect(parsed.cleanTitle.toLowerCase()).toBe("gra o tron");
    expect(parsed.cleanTitle).not.toContain("20");
    expect(parsed.season).toBe(6);
    expect(parsed.episode).toBe(4);
  });

  it("recognizes hash/redacted names and junk titles", () => {
    expect(isHashLikeName("a1b2c3d4e5f6a7b8c9d0e1f2")).toBe(true);
    expect(isHashLikeName("d41d8cd98f00b204e9800998ecf8427e")).toBe(true);
    expect(isHashLikeName("Game of Thrones")).toBe(false);
    expect(isJunkTitle("31")).toBe(true);
    expect(isJunkTitle("Landman")).toBe(false);
  });

  it("parses single-word show basenames with SxxEyy (Landman, Suits)", () => {
    const landman = parseRelease("Landman.S01E03.Sur.le.seuil.de.lenfer.MULTi.1080p.BluRay.REMUX.AVC.TrueHD.5.1-ANGERFIST007.mkv");
    expect(landman.cleanTitle).toBe("Landman");
    expect(landman.season).toBe(1);
    expect(landman.episode).toBe(3);
    const suits = parseRelease("Suit season 1-9 complete [BDRemux]/Suits S01E01 [BDRemux].mkv");
    expect(suits.cleanTitle).toBe("Suits");
    expect(suits.season).toBe(1);
    expect(suits.episode).toBe(1);
  });

  it("keeps parent show context separate from episode-title files", () => {
    const parent = parseRelease("The Bear S03 1080p DSNP HDR10Plus DDP5.1 H.264");
    const file = parseRelease("Focaccia.mkv");
    expect(parent.cleanTitle).toBe("The Bear");
    expect(parent.season).toBe(3);
    expect(file.cleanTitle).toBe("Focaccia");
  });

  it("uses the advisory torrent parser for season and episode extraction", () => {
    const parsed = parseRelease("Game.of.Thrones.S08E01.1080p.BluRay.x265-HYPERION.mkv");
    expect(parsed.cleanTitle).toBe("Game of Thrones");
    expect(parsed.season).toBe(8);
    expect(parsed.episode).toBe(1);
    expect(parsed.externalParser?.group).toBe("HYPERION");
  });

  it("uses file basename over collection folder path", () => {
    const parsed = parseRelease("Back to the Future Trilogy (1985-1990)/Back.to.the.Future.Part.II.1989.2160p.UHD.BluRay.x265.HDR.mkv");
    expect(parsed.cleanTitle).toBe("Back to the Future Part II");
    expect(parsed.year).toBe(1989);
  });

  it.each([
    ["Avengers.Infinity.War.2018.1080p.BluRay.x264-FGT.mkv", "Avengers Infinity War", 2018],
    ["Captain.America.The.First.Avenger.2011.1080p.BluRay.x264.mkv", "Captain America the First Avenger", 2011],
    ["Rush.Hour.1998.1080p.WEB-DL.RARBG.mkv", "Rush Hour", 1998],
    ["Agkzko4bq04totwcg.White.Chicks.2004.1080p.WEB-DL.mkv", "White Chicks", 2004],
    ["Secret.Obsession.2019.1080p.NF.WEB-DL.mkv", "Secret Obsession", 2019],
    ["Shot.Caller.2017.1080p.BluRay.x264-YTS.mkv", "Shot Caller", 2017],
    ["Goodfellas.1990.1080p.BluRay.x264-FraMeSToR.mkv", "Goodfellas", 1990],
    ["Office.Space.1999.1080p.BluRay.x264.mkv", "Office Space", 1999],
    ["Anchorman.The.Legend.of.Ron.Burgundy.2004.1080p.BluRay.mkv", "Anchorman the Legend of Ron Burgundy", 2004],
    ["Shutter.Island.2010.1080p.BluRay.mkv", "Shutter Island", 2010],
    ["21.Jump.Street.2012.1080p.BluRay.mkv", "21 Jump Street", 2012],
    ["Shrek.2.2004.1080p.BluRay.mkv", "Shrek 2", 2004],
    ["Shrek.the.Third.2007.1080p.BluRay.mkv", "Shrek the Third", 2007],
    ["The.Emperor's.New.Groove.2000.1080p.BluRay.mkv", "The Emperor s New Groove", 2000],
    ["Ted.Kira.Ted.Kira.2012.1080p.BluRay.mkv", "Ted", 2012],
    ["Bohemian.Rhapsody.2018.1080p.BluRay.x264-FLUX.mkv", "Bohemian Rhapsody", 2018]
  ])("parses noisy movie title %s", (raw, expectedTitle, expectedYear) => {
    const parsed = parseRelease(raw);
    expect(parsed.cleanTitle).toBe(expectedTitle);
    expect(parsed.year).toBe(expectedYear);
  });

  it.each([
    ["Project Hail Mary It Dual Yg Project Hail Mary", "Project Hail Mary"],
    ["Project Hail Mary Yg Project Hail Mary", "Project Hail Mary"],
    ["Obsession Obsession", "Obsession"],
    ["Obsession Obesssion Compressed", "Obsession"]
  ])("deduplicates noisy title fragments from %s", (raw, expectedTitle) => {
    expect(parseRelease(raw).cleanTitle).toBe(expectedTitle);
  });
});
