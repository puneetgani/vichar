// lucide ships ES modules that Jest can't load, and tests don't need icon drawings.
module.exports = new Proxy({ __esModule: true }, { get: (target, name) => target[name] ?? (() => null) });
