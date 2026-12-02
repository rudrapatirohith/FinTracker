const coreApiOrigin = new URL(
  process.env.CORE_API_URL ||
    process.env.NEXT_PUBLIC_CORE_API_URL ||
    "http://localhost:8080"
).origin;

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        // Keep browser requests on the frontend origin while Next proxies the
        // request to Spring. Response Set-Cookie headers are returned to the
        // frontend host, making refresh cookies first-party.
        source: "/api/:path*",
        destination: `${coreApiOrigin}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        // The OAuth handoff code briefly arrives in the callback query string.
        // Prevent the browser from including that URL in a Referer header and
        // disable caching while the callback consumes the one-time credential.
        source: "/auth/callback",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
