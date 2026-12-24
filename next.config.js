/** @type {import("next").NextConfig} */
const nextConfig = {
  devIndicators: false,
  ...(process.env.GITHUB_PAGES === '1'
    ? {
        output: 'export',
        images: { unoptimized: true },
        basePath: '/ai-outbound-annotation-portfolio',
        assetPrefix: '/ai-outbound-annotation-portfolio/',
        trailingSlash: true,
        typescript: { ignoreBuildErrors: true },
      }
    : {}),
  // Above the route's 33 MiB multipart cap: avoid Next's default 10 MiB truncation.
  experimental: { proxyClientMaxBodySize: '34mb' },
  // Keep verification builds separate from the running preview server.
  distDir: process.env.NEXT_BUILD_DIR || '.next',
  allowedDevOrigins: ["*.rush.zhenguanyu.com", "*.rush-dev.zhenguanyu.com"],
  // 对外保留网关可访问的地址，内部复用既有后台页面及布局。
  async rewrites() {
    return [
      { source: '/console/rules', destination: '/admin/rules' },
      {
        source: '/console/knowledge',
        destination: '/admin/knowledge',
      },
    ];
  },
  // 允许外部访问（用于 HMR Bridge）
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET, POST, PUT, DELETE, OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type, Authorization",
          },
        ],
      },
    ];
  },
};

module.exports = (phase) => {
  // Even direct next build (without pnpm lifecycle scripts) must validate the lock.
  if (phase === 'phase-production-build' || phase === 'phase-development-server') {
    require('./scripts/migration-plan.cjs').checkPlan();
  }
  return nextConfig;
};
