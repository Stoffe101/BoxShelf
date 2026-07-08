export interface TmdbImageConfig {
  secure_base_url: string;
  poster_sizes: string[];
  backdrop_sizes: string[];
}

const defaultConfig: TmdbImageConfig = {
  secure_base_url: "https://image.tmdb.org/t/p/",
  poster_sizes: ["w92", "w154", "w185", "w342", "w500", "w780", "original"],
  backdrop_sizes: ["w300", "w780", "w1280", "original"]
};

const chooseSize = (sizes: string[], preferred: string): string => (sizes.includes(preferred) ? preferred : sizes.at(-1) ?? "original");

export const tmdbImageUrl = (
  path: string | null | undefined,
  kind: "poster" | "backdrop",
  config: TmdbImageConfig = defaultConfig
): string | undefined => {
  if (!path) return undefined;
  const size = kind === "poster" ? chooseSize(config.poster_sizes, "w500") : chooseSize(config.backdrop_sizes, "w1280");
  return `${config.secure_base_url}${size}${path}`;
};
