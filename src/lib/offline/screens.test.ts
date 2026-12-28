import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { SCREENS } from "./screens";

it("lists every page there is", () => {
  const files = readdirSync("src/app/[lang]", { recursive: true, encoding: "utf8" });
  const pages = files
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /(^|\/)page\.tsx$/.test(file) && !file.startsWith("[...missing]"))
    // Folders in parentheses don't show in the address.
    .map((file) => `/${file.split("/").slice(0, -1).filter((folder) => !folder.startsWith("(")).join("/")}`);
  expect(pages.sort()).toEqual([...SCREENS].sort());
});
