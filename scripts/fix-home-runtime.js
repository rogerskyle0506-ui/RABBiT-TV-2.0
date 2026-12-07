// scripts/fix-home-runtime.js
// Keep the sports replay modal in the Home route that owns its state, rather
// than rendering it inside every media card.
import fs from "node:fs";
import path from "node:path";

const patchPath = path.resolve("patches/index.tsx");
const routePath = path.resolve("src/routes/index.tsx");

if (!fs.existsSync(patchPath)) {
  throw new Error(`Missing Home route patch: ${patchPath}`);
}

let source = fs.readFileSync(patchPath, "utf8");

// A MediaCard has no access to heroSportReplayItem. Remove the accidental
// modal placement there, then mount the single modal inside Home instead.
source = source.replace(
  /\n\s*<SportsReplayPlayerModal\s+item=\{heroSportReplayItem\}[\s\S]*?\/>\s*/,
  "\n"
);

const modalMarker = "<SportsReplayPlayerModal\n        item={heroSportReplayItem}";
if (!source.includes(modalMarker)) {
  const mainEnd = "    </main>\n  );\n}";
  if (!source.includes(mainEnd)) {
    throw new Error("Could not find the Home route closing block to mount the replay modal.");
  }
  const modal = `      <SportsReplayPlayerModal
        item={heroSportReplayItem}
        appTheme={appTheme}
        onClose={() => setHeroSportReplayItem(null)}
      />\n`;
  source = source.replace(mainEnd, `${modal}    </main>\n  );\n}`);
}

fs.mkdirSync(path.dirname(routePath), { recursive: true });
fs.writeFileSync(patchPath, source, "utf8");
fs.writeFileSync(routePath, source, "utf8");
console.log("Fixed replay modal scope and synchronized src/routes/index.tsx.");
