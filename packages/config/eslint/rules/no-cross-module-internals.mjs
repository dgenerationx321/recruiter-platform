import path from 'node:path';

const MODULE_PATH = /[\\/]src[\\/]modules[\\/]([^\\/]+)(?:[\\/](.*))?$/;

/** For a file path inside src/modules/<name>/..., returns { name, rest }; otherwise undefined. */
function moduleOf(filePath) {
  const match = MODULE_PATH.exec(filePath);
  if (!match) return undefined;
  return { name: match[1], rest: match[2] ?? '' };
}

/** Only the module folder itself or its index file count as the public surface. */
function isPublicEntry(rest) {
  return rest === '' || /^index(\.[cm]?[jt]sx?)?$/.test(rest);
}

/**
 * Modular-monolith boundary (CLAUDE.md, docs/lld-api.md §12.4): code in src/modules/<a> may
 * import another module <b> only through src/modules/<b>/index.ts, which exports its Nest
 * module, public service and domain events. Reaching into <b>/infra, <b>/domain,
 * <b>/application or <b>/api is an error.
 *
 * @type {import('eslint').Rule.RuleModule}
 */
export const noCrossModuleInternals = {
  meta: {
    type: 'problem',
    docs: {
      description: "Disallow importing another module's internals; use its public index.ts",
    },
    schema: [],
    messages: {
      internal:
        "Module '{{from}}' must not import '{{to}}' internals ({{path}}). Import from the module's public index (modules/{{to}}) and use its exported service or domain events.",
    },
  },
  create(context) {
    const filename = context.filename;
    const from = moduleOf(filename);
    if (!from) return {};

    function check(node, source) {
      if (typeof source !== 'string' || !source.startsWith('.')) return;
      const target = moduleOf(path.resolve(path.dirname(filename), source));
      if (!target || target.name === from.name || isPublicEntry(target.rest)) return;
      context.report({
        node,
        messageId: 'internal',
        data: { from: from.name, to: target.name, path: source },
      });
    }

    return {
      ImportDeclaration: (node) => check(node.source, node.source.value),
      ExportNamedDeclaration: (node) => node.source && check(node.source, node.source.value),
      ExportAllDeclaration: (node) => check(node.source, node.source.value),
      ImportExpression: (node) =>
        node.source.type === 'Literal' && check(node.source, node.source.value),
    };
  },
};

export const recruitPlugin = {
  meta: { name: 'recruit' },
  rules: { 'no-cross-module-internals': noCrossModuleInternals },
};
