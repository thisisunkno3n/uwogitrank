import type { NextConfig } from "next";
import { BASE_PATH } from "./src/basePath";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["postgres"],
};

export default nextConfig;
