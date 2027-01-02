import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/** Supplier files go from the browser straight to storage, so that address must be allowed. Empty without storage. */
function storageOrigin() {
  const { STORAGE_BUCKET, STORAGE_ENDPOINT, STORAGE_REGION } = process.env;
  if (STORAGE_ENDPOINT) return new URL(STORAGE_ENDPOINT).origin;
  return STORAGE_BUCKET && STORAGE_REGION ? `https://${STORAGE_BUCKET}.s3.${STORAGE_REGION}.amazonaws.com` : "";
}

/**
 * What a page may load and contact. Pictures only come from known addresses: text written by an AI or a supplier
 * could otherwise contain a picture whose address carries data out of the page.
 * shortcut: 'unsafe-inline' for scripts, because Next.js starts pages with inline scripts. A nonce would remove it, but makes every page dynamic.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Google: account pictures. svgl.app: model icons
  "img-src 'self' data: blob: https://lh3.googleusercontent.com https://svgl.app",
  "font-src 'self' data:",
  `connect-src 'self' ${storageOrigin()}`.trim(),
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentSecurityPolicy },
        // For browsers that do not know frame-ancestors
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // A supplier's link holds their token, so other sites must never see the address of a page.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        // Browsers ignore it on http://localhost
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
      ],
    },
  ],
};

export default nextConfig;
