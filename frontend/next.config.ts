import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const PRIVATE_CACHE_HEADERS = [
  {
    key: "Cache-Control",
    value: "private, no-store, no-cache, must-revalidate",
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:all*(svg|jpg|jpeg|png|webp|ico|woff2)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/api/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/dashboard/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/subjects/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/doubts/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/papers/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/tutor/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
      {
        source: "/materials/:path*",
        headers: PRIVATE_CACHE_HEADERS,
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN,
  },
});
