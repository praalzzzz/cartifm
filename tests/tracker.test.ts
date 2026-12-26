import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTags,
  canonicalEraName,
  eraPeriod,
  extractLinks,
  mapRows,
  normalizeText,
  parseDuration,
  parseName,
  parseTracker,
  resolveAudioUrl,
  slugify,
} from "../src/lib/tracker";

test("normalizeText lowercases and strips punctuation", () => {
  assert.equal(normalizeText("Pissy Pamper [V1]"), "pissy pamper v1");
  assert.equal(normalizeText("FE!N"), "fe n");
  assert.equal(slugify("MUSIC [V3]"), "music-v3");
});

test("canonicalEraName maps aliases to one era", () => {
  assert.equal(canonicalEraName("tm b"), "TMB Collab");
  assert.equal(canonicalEraName("die lit"), "Die Lit");
  assert.equal(canonicalEraName("Die Lit"), "Die Lit");
  assert.equal(canonicalEraName("Music V3"), "MUSIC [V3]");
});

test("eraPeriod gives the tracker period", () => {
  assert.deepEqual(eraPeriod("Die Lit"), ["2017", "2019"]);
});

test("parseName extracts artist, features, producers and version tags", () => {
  const parsed = parseName("Young Nudy & Pi'erre Bourne - Pissy Pamper [V4] (Kid Cudi)");
  assert.ok(parsed.title.startsWith("Pissy Pamper"));
  assert.ok(parsed.artist?.includes("Nudy"));
  assert.ok(parsed.versionTags.includes("V4"));
  assert.equal(parseName("Super Soaker*").title, "Super Soaker");
});

test("audio links resolve to a stream and non-audio links do not", () => {
  assert.equal(
    resolveAudioUrl("https://pillows.su/f/6ab38db6ddc61cc315cd00f48bc52c7e"),
    "https://api.pillows.su/api/download/6ab38db6ddc61cc315cd00f48bc52c7e",
  );
  assert.equal(resolveAudioUrl("https://www.youtube.com/watch?v=x"), null);
  assert.deepEqual(extractLinks("https://pillows.su/f/abc123, https://drive.google.com/file/d/1x"), [
    "https://pillows.su/f/abc123",
    "https://drive.google.com/file/d/1x",
  ]);
});

test("parseDuration reads m:ss and h:mm:ss", () => {
  assert.equal(parseDuration("3:20"), 200);
  assert.equal(parseDuration("1:02:03"), 3723);
  assert.equal(parseDuration(""), null);
});

test("buildTags keeps known tags only", () => {
  const tags = buildTags({
    type: "Remix",
    availability: "Snippet",
    quality: "CD Quality",
    notes: "",
    title: "Pissy Pamper",
    versionTags: [],
  });
  assert.ok(tags.includes("Snippet"));
  assert.ok(tags.includes("High Quality"));
  assert.ok(tags.includes("Remix"));
});

test("mapRows and parseTracker skip banner rows and keep real songs", () => {
  const csv = [
    '"Era","Name","Type","Availability","Quality","Notes","Track Length","Date 1","Date 2","Links"',
    '"004PF","Carti Hub","","","","","","Aug 16, 2900","","https://discord.gg/x"',
    '"Die Lit","Pissy Pamper","","Full","High Quality","","3:20","Jul 19, 2022","2019","https://pillows.su/f/6ab38db6ddc61cc315cd00f48bc52c7e"',
  ].join("\n");
  const rows = mapRows(csv);
  assert.equal(rows.rows.length, 2);
  const records = parseTracker(csv, "tracker1");
  assert.equal(records.length, 1);
  assert.equal(records[0].title, "Pissy Pamper");
  assert.equal(records[0].playable, true);
  assert.equal(records[0].eraName, "Die Lit");
});
