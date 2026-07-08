export const detectTags = (raw: string): string[] => {
  const text = raw.toLowerCase();
  const tags = new Set<string>();

  const checks: Array<[RegExp, string]> = [
    [/\b(2160p|4k|uhd)\b/i, "4K"],
    [/\b1080p\b/i, "1080p"],
    [/\b720p\b/i, "720p"],
    [/\bbluray|blu-ray|bdrip|brrip\b/i, "BluRay"],
    [/\bweb[- .]?dl\b/i, "WEB-DL"],
    [/\bwebrip\b/i, "WEBRip"],
    [/\bremux\b/i, "REMUX"],
    [/\bhdr10?|hdr\b/i, "HDR"],
    [/\bdv\b|\bdolby[ .-]?vision\b/i, "Dolby Vision"],
    [/\bhevc\b|\bh\.?265\b|\bx265\b/i, "HEVC"],
    [/\bavc\b|\bh\.?264\b|\bx264\b/i, "AVC"],
    [/\bmulti\b|\bmultisubs?\b/i, "MULTi"],
    [/\bswe(?:dish)?\b|\bsvenska\b|\bnordic\b|\bnor(?:dic|wegian)?\b|\bdan(?:ish)?\b|\bfin(?:nish)?\b/i, "Nordic"],
    [/\b(subbed|subs?|subtitles?)\b/i, "Subbed"],
    [/\b(dubbed|dual[ .-]?audio|multi[ .-]?audio)\b/i, "Dubbed"]
  ];

  for (const [pattern, tag] of checks) {
    if (pattern.test(text)) tags.add(tag);
  }

  if (/\bswe(?:dish)?\b|\bsvenska\b/i.test(text)) tags.add("Swedish");
  return [...tags];
};

export const splitTagGroups = (tags: string[]) => ({
  qualityTags: tags.filter((tag) => ["4K", "1080p", "720p", "HDR", "Dolby Vision", "REMUX"].includes(tag)),
  languageTags: tags.filter((tag) => ["MULTi", "Swedish", "Nordic", "Subbed", "Dubbed"].includes(tag)),
  codecTags: tags.filter((tag) => ["HEVC", "AVC"].includes(tag)),
  sourceTags: tags.filter((tag) => ["BluRay", "WEB-DL", "WEBRip"].includes(tag))
});
