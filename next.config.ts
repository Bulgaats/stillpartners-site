import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {serverActions: {bodySizeLimit: "4mb"}},
  serverExternalPackages: ['tesseract.js','tesseract.js-core','@napi-rs/canvas'],
  outputFileTracingIncludes: {'/office/payrun':[
    './node_modules/tesseract.js/src/worker-script/**/*',
    './node_modules/tesseract.js-core/tesseract-core-lstm.wasm*',
    './node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    './node_modules/@napi-rs/canvas-linux-*/**/*',
  ]},
  poweredByHeader: false,
  images: {
    localPatterns: [
      {
        pathname: "/assets/logo/**",
        search: "?v=20260427-cache-reset"
      }
    ]
  },
  outputFileTracingRoot: process.cwd()
};

export default nextConfig;
