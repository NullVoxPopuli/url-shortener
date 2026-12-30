import { buildMacros } from '@embroider/macros/babel';

import { setConfig } from '@warp-drive/build-config';

const macros = buildMacros({
  configure(config) {
    setConfig(config, {
      // http://links.nvp.local is not a secure context, so browsers leave out crypto.randomUUID
      polyfillUUID: true,
    });
  },
});

export default {
  plugins: [
    [
      '@babel/plugin-transform-typescript',
      {
        allExtensions: true,
        onlyRemoveTypeImports: true,
        allowDeclareFields: true,
      },
    ],
    [
      'babel-plugin-ember-template-compilation',
      {
        transforms: [...macros.templateMacros],
      },
    ],
    [
      'module:decorator-transforms',
      {
        runtime: {
          import: import.meta.resolve('decorator-transforms/runtime-esm'),
        },
      },
    ],
    [
      '@babel/plugin-transform-runtime',
      {
        absoluteRuntime: import.meta.dirname,
        useESModules: true,
        regenerator: false,
      },
    ],
    ...macros.babelMacros,
  ],
  generatorOpts: {
    compact: false,
  },
};
