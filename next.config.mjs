/**
 * Static export for GitHub Pages. BASE_PATH picks where this copy is served:
 *   /wj-loan-screening        -> standalone app
 *   /sa-hub/loan-screening    -> SA Hub copy
 * Both are on mohdridzuan87.github.io, so they share settings (same localStorage origin).
 */
const basePath = process.env.BASE_PATH || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
};
export default nextConfig;
