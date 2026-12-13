// Import rules between the projects of the monorepo. A new rule says why in a comment.
module.exports = {
  forbidden: [
    { name: "no-cycles", severity: "error", from: {}, to: { circular: true } },
    { name: "no-unresolved", severity: "error", from: {}, to: { couldNotResolve: true } },
    {
      // A package is a library: it never reaches into a deployable.
      name: "packages-do-not-import-apps",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^apps/" },
    },
    {
      name: "apps-do-not-import-each-other",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/([^/]+)/", pathNot: "^apps/$1/" },
    },
    {
      // The Worker runs in workerd: no Node module (`node:*`, `fs`…).
      name: "worker-stays-on-workers",
      severity: "error",
      from: { path: "^apps/worker/src/" },
      to: { dependencyTypes: ["core"] },
    },
    {
      // The contract is the leaf every other package and app builds on: npm `zod` only (a type
      // import of nothing else), never another project of the repository.
      name: "contract-is-a-leaf",
      severity: "error",
      from: { path: "^packages/contract/src/", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "^packages/contract/", dependencyTypesNot: ["npm"] },
    },
    {
      name: "contract-uses-only-zod",
      severity: "error",
      from: { path: "^packages/contract/src/", pathNot: "\\.test\\.ts$" },
      to: {
        dependencyTypes: [
          "npm",
          "npm-dev",
          "npm-peer",
          "npm-optional",
          "npm-bundled",
          "npm-no-pkg",
          "npm-unknown",
        ],
        pathNot: "node_modules/zod/",
      },
    },
  ],
  options: {
    doNotFollow: { path: "(^|/)(node_modules|dist)/" },
    exclude: "(^|/)(node_modules|dist|\\.wrangler)/",
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types", "default"],
    },
  },
};
