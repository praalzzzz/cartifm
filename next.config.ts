import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // Needed so the desktop build can ship a self-contained server.
  output: "standalone",
  poweredByHeader: false,
  // Ship the SQLite file inside the serverless bundle on Vercel.
  // Without this, every API route fails with "unable to open database file".
  outputFileTracingIncludes: {
    "/api/**/*": ["./data/cartifm.db"],
  },
  serverExternalPackages: ["ws"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "api.pillows.su" },
      { protocol: "https", hostname: "i.imgur.com" },
      { protocol: "https", hostname: "imgur.gg" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
