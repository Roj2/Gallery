import assert from "node:assert/strict";
import { test } from "node:test";
import { sortFiles } from "../src/sort.ts";

const file = (name: string, modified_ms: number, size: number) => ({ path: name, name, modified_ms, size });
const files = [file("IMG_10.jpg", 2, 30), file("img_2.jpg", 3, 10), file("IMG_1.jpg", 1, 20)];
const names = (sort: Parameters<typeof sortFiles>[1]) => sortFiles(files, sort).map((f) => f.name);

test("names sort by number, ignoring case", () => {
  assert.deepEqual(names("name-asc"), ["IMG_1.jpg", "img_2.jpg", "IMG_10.jpg"]);
  assert.deepEqual(names("name-desc"), ["IMG_10.jpg", "img_2.jpg", "IMG_1.jpg"]);
});

test("dates and sizes sort both ways", () => {
  assert.deepEqual(names("date-desc"), ["img_2.jpg", "IMG_10.jpg", "IMG_1.jpg"]);
  assert.deepEqual(names("date-asc"), ["IMG_1.jpg", "IMG_10.jpg", "img_2.jpg"]);
  assert.deepEqual(names("size-desc"), ["IMG_10.jpg", "IMG_1.jpg", "img_2.jpg"]);
  assert.deepEqual(names("size-asc"), ["img_2.jpg", "IMG_1.jpg", "IMG_10.jpg"]);
});

test("the original list is left alone", () => {
  names("name-asc");
  assert.equal(files[0].name, "IMG_10.jpg");
});
