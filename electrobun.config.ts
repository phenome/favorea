const config = {
  app: {
    name: "favorea",
    identifier: "dev.favorea.app",
    version: "0.1.0",
  },
  build: {
    bun: {
      entrypoint: "src/bun/index.ts",
    },
    views: {
      mainview: {
        entrypoint: "src/mainview/index.tsx",
      },
    },
    copy: {
      "src/mainview/index.html": "views/mainview/index.html",
      "src/mainview/index.css": "views/mainview/index.css",
      "src/node-worker/shared-names-worker.mjs": "workers/shared-names-worker.mjs",
      "src/node-worker/shared-names-node.mjs": "workers/shared-names-node.mjs",
    },
    mac: { bundleCEF: false },
    win: { bundleCEF: false },
    linux: { bundleCEF: false },
  },
};

export default config;
