const nextConfig = {
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // The XML resolver reads nation packs dynamically at runtime. Include the
  // complete dataset in every server route so deployment tracing can never drop
  // UK/Poland/any other nation just because a particular route did not contain a
  // literal filename during build analysis.
  outputFileTracingIncludes: {
    '/*': ['./data/wotxml/**/*']
  }
};
export default nextConfig;
