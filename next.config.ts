import type { NextConfig } from "next";
import { BASE_PATH } from "./src/basePath";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
  // The board used to live at `/`. Links that carry its filters still open it.
  async redirects() {
    return ["period", "faculty", "program"].map((key) => ({
      source: "/",
      has: [{ type: "query" as const, key }],
      destination: "/leaderboard",
      permanent: false,
    }));
  },
};

export default nextConfig;
