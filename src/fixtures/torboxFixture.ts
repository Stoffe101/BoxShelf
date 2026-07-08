import type { NormalizedTorBoxItem } from "../types/domain.js";

const gb = (value: number) => Math.round(value * 1024 * 1024 * 1024);

export const torboxFixture: NormalizedTorBoxItem[] = [
  {
    torboxItemId: "fixture-hp-collection",
    source: "torrent",
    rawName: "Harry Potter Complete Collection 2001-2011 MULTi 1080p BluRay REMUX VC-1-AVC-GLaDOS",
    addedAt: "2026-07-01T20:00:00Z",
    size: gb(212),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Collection", "1080p", "BluRay", "REMUX", "MULTi"],
    files: [
      { fileId: "hp-1", fileName: "Harry Potter and the Philosopher's Stone (2001) 1080p BluRay REMUX.mkv", fileSize: gb(24.7) },
      { fileId: "hp-2", fileName: "Harry Potter and the Chamber of Secrets (2002) 1080p BluRay REMUX.mkv", fileSize: gb(27.2) },
      { fileId: "hp-3", fileName: "Harry Potter and the Prisoner of Azkaban (2004) 1080p BluRay REMUX.mkv", fileSize: gb(25.9) },
      { fileId: "hp-4", fileName: "Harry Potter and the Goblet of Fire (2005) 1080p BluRay REMUX.mkv", fileSize: gb(28.1) },
      { fileId: "hp-5", fileName: "Harry Potter and the Order of the Phoenix (2007) 1080p BluRay REMUX.mkv", fileSize: gb(25.4) },
      { fileId: "hp-6", fileName: "Harry Potter and the Half-Blood Prince (2009) 1080p BluRay REMUX.mkv", fileSize: gb(29.6) },
      { fileId: "hp-7", fileName: "Harry Potter and the Deathly Hallows Part 1 (2010) 1080p BluRay REMUX.mkv", fileSize: gb(25.8) },
      { fileId: "hp-8", fileName: "Harry Potter and the Deathly Hallows Part 2 (2011) 1080p BluRay REMUX.mkv", fileSize: gb(25.5) }
    ]
  },
  {
    torboxItemId: "fixture-gilmore-s05",
    source: "torrent",
    rawName: "Gilmore Girls S05 1080p WEB-DL DD5.1 H.264",
    addedAt: "2026-07-02T12:30:00Z",
    size: gb(42),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Series", "Season Pack", "1080p", "WEB-DL"],
    files: Array.from({ length: 22 }, (_, index) => ({
      fileId: `gg-s05e${String(index + 1).padStart(2, "0")}`,
      fileName: `Gilmore Girls S05E${String(index + 1).padStart(2, "0")} 1080p WEB-DL DD5.1.mkv`,
      fileSize: gb(1.8)
    }))
  },
  {
    torboxItemId: "fixture-bear-episode",
    source: "torrent",
    rawName: "The Bear S05E08 1080p WEB-DL DDP5.1 H.264",
    addedAt: "2026-07-03T10:15:00Z",
    size: gb(2.1),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Series", "Episode", "1080p", "WEB-DL"],
    files: [{ fileId: "bear-s05e08", fileName: "The Bear S05E08 1080p WEB-DL DDP5.1 H.264.mkv", fileSize: gb(2.1) }]
  },
  {
    torboxItemId: "fixture-your-name",
    source: "torrent",
    rawName: "[NoobSubs] Your Name 2016 (1440p BluRay x265 10bit AAC)",
    addedAt: "2026-07-04T09:20:00Z",
    size: gb(7.6),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Anime", "Movie", "BluRay", "HEVC"],
    files: [{ fileId: "your-name", fileName: "[NoobSubs] Your Name 2016 (1440p BluRay x265 10bit AAC).mkv", fileSize: gb(7.6) }]
  },
  {
    torboxItemId: "fixture-lilla",
    source: "usenet",
    rawName: "Lilla Jonssonligan Pa Kollo (2004) SWEDISH 1080p WEBRip x264",
    addedAt: "2026-07-05T11:00:00Z",
    size: gb(4.8),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Movie", "Swedish", "Nordic", "1080p", "WEBRip"],
    files: [{ fileId: "lilla-kollo", fileName: "Lilla.Jonssonligan.Pa.Kollo.2004.SWEDISH.1080p.WEBRip.x264.mkv", fileSize: gb(4.8) }]
  },
  {
    torboxItemId: "fixture-unmatched",
    source: "torrent",
    rawName: "ZZZ.Private.Camera.Dump.Random.Release.1999.720p",
    addedAt: "2026-07-06T08:00:00Z",
    size: gb(1.2),
    status: "downloaded",
    cached: true,
    ready: true,
    playable: true,
    tags: ["Needs Fixing", "720p"],
    files: [{ fileId: "unmatched-file", fileName: "ZZZ.Private.Camera.Dump.Random.Release.1999.720p.mkv", fileSize: gb(1.2) }]
  }
];
