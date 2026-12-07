// Installed only in an isolated Playwright context by check.py.
(() => {
  const listeners = new Map();
  const files = new Map();
  const plugins = {
    ZanshinTsuzuri: ["entitlement", "product", "purchase", "restore", "addListener", "removeListener"],
    ZanshinPaperTouch: ["prepare", "impact"],
    App: ["addListener", "removeListener"],
    ZanshinAppLanguage: ["getPreferredLocalizations"],
    Filesystem: ["readFile", "writeFile", "deleteFile"],
  };
  const fixture = window.notebookFixture = {
    state: "unowned", outcome: "cancelled", files,
    notify(value) {
      this.state = value;
      listeners.get("entitlementChanged")?.({ state: value });
    },
  };
  window.CapacitorCustomPlatform = { name: "ios" };
  window.Capacitor = {
    PluginHeaders: Object.entries(plugins).map(([name, methods]) => ({
      name,
      methods: methods.map((method) => ({ name: method, rtype: method === "addListener" ? "callback" : "promise" })),
    })),
    nativeCallback(plugin, method, args, callback) {
      if (method === "addListener") listeners.set(args.eventName, callback);
      return "fixture-listener";
    },
    async nativePromise(plugin, method, args = {}) {
      if (plugin === "ZanshinAppLanguage") return { languages: [navigator.language] };
      if (plugin === "Filesystem") {
        if (method === "readFile" && !files.has(args.path)) throw Object.assign(new Error("Missing fixture file"), { code: "OS-PLUG-FILE-0008" });
        if (method === "writeFile") files.set(args.path, args.data);
        if (method === "deleteFile") files.delete(args.path);
        return { data: files.get(args.path) };
      }
      if (plugin === "ZanshinTsuzuri") {
        if (method === "entitlement") return { state: fixture.state };
        if (method === "product") return { state: "ready", price: "TEST" };
        if (method === "purchase" || method === "restore") {
          if (fixture.outcome === "verified") fixture.state = "verified";
          return { state: fixture.outcome };
        }
      }
      return {};
    },
  };
})();
