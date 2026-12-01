import { rmSync } from "node:fs";

// The Cloudflare build writes its deploy settings, including absolute paths on
// the build machine, into dist. Capacitor copies all of dist into the iOS app,
// so remove those files after each copy.
for (const name of ["wrangler.json", ".assetsignore"]) {
  rmSync(new URL(`../ios/App/App/public/${name}`, import.meta.url), { force: true });
}
