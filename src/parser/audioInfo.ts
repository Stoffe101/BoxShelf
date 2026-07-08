export interface AudioInfo {
  summary?: string;
  codecs: string[];
  channels: string[];
  languages: string[];
  flags: string[];
}

const unique = (items: string[]) => [...new Set(items)];

export const detectAudioInfo = (...values: Array<string | undefined>): AudioInfo => {
  const text = values.filter(Boolean).join(" ");
  const normalized = text.toLowerCase();
  const codecs: string[] = [];
  const channels: string[] = [];
  const languages: string[] = [];
  const flags: string[] = [];

  const codecChecks: Array<[RegExp, string]> = [
    [/\bdts[- .]?hd(?:[- .]?ma)?\b/i, "DTS-HD MA"],
    [/\bdts\b/i, "DTS"],
    [/\btruehd\b/i, "TrueHD"],
    [/\batmos\b/i, "Atmos"],
    [/\be-?ac-?3\b|\bddp\b|\bdd\+\b/i, "EAC3"],
    [/\bac-?3\b|\bdd\b/i, "AC3"],
    [/\baac\b/i, "AAC"],
    [/\bflac\b/i, "FLAC"]
  ];

  const languageChecks: Array<[RegExp, string]> = [
    [/\beng(?:lish)?\b/i, "English"],
    [/\bswe(?:dish)?\b|\bsvenska\b/i, "Swedish"],
    [/\bjpn|japanese\b/i, "Japanese"],
    [/\bfre|fra|french\b/i, "French"],
    [/\bger|deu|german\b/i, "German"],
    [/\bspa|spanish\b/i, "Spanish"]
  ];

  for (const [pattern, label] of codecChecks) {
    if (pattern.test(text)) codecs.push(label);
  }
  for (const [pattern, label] of languageChecks) {
    if (pattern.test(text)) languages.push(label);
  }

  if (/\b7[ .]1\b/.test(normalized)) channels.push("7.1");
  if (/\b5[ .]1\b/.test(normalized)) channels.push("5.1");
  if (/\b2[ .]0\b|\bstereo\b/.test(normalized)) channels.push("2.0");
  if (/\bmulti\b|\bmultiaudio\b/i.test(text)) flags.push("MULTi");
  if (/\bdual[ .-]?audio\b|\bdual\b/i.test(text)) flags.push("Dual Audio");
  if (/\bcommentary\b/i.test(text)) flags.push("Commentary");
  if (/\bdubbed?\b/i.test(text)) flags.push("Dubbed");
  if (/\bsubbed?\b|\bsubs?\b/i.test(text)) flags.push("Subbed");

  const parts = [...unique(languages), ...unique(codecs), ...unique(channels), ...unique(flags)];
  return {
    summary: parts.length ? parts.join(" / ") : undefined,
    codecs: unique(codecs),
    channels: unique(channels),
    languages: unique(languages),
    flags: unique(flags)
  };
};
