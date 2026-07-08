import { resolveStream } from "../services/streamResolver.js";

export const handleStream = async (_type: "movie" | "series", id: string) => ({
  streams: await resolveStream(id),
  cacheMaxAge: 0
});
