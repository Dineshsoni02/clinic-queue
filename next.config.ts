import type { NextConfig } from "next";

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  // Bundled like our own code. Otherwise Turbopack links to it with a junction on Windows, which some
  // protected environments do not follow (error 448).
  transpilePackages: ["pg"],
  reactStrictMode: true,
  typedRoutes: true,
  headers: () =>
    Promise.resolve([
      {
        source: "/:path*",
        headers: [
          // A patient's link is a secret, so no other site may learn it from a referrer.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ]),
};

export default config;
