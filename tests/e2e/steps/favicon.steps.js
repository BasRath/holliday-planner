import { createBdd } from "playwright-bdd";
import { expect } from "@playwright/test";

const { Given, When, Then } = createBdd();
let pages;

Given("a visitor opens the planner", async ({ page }) => {
  await page.goto("/");
});

When("the visitor checks the tab icon on each planner page", async ({ page }) => {
  pages = [];
  for (const path of ["/", "/profile", "/events"]) {
    await page.goto(path);
    const icons = await page.locator('head link[rel="icon"]').evaluateAll((links) =>
      links.map((link) => ({ href: link.getAttribute("href"), type: link.getAttribute("type") })));
    const responses = [];
    for (const icon of icons) {
      const response = await page.request.get(icon.href);
      responses.push({ status: response.status(), contentType: response.headers()["content-type"] });
    }
    pages.push({ path, icons, responses });
  }
});

Then("each page provides a usable SVG icon and PNG fallback", async ({ page }) => {
  for (const result of pages) {
    expect(result.icons, result.path).toEqual([
      { href: "/favicon.png", type: "image/png" },
      { href: "/favicon.svg", type: "image/svg+xml" },
    ]);
    expect(result.responses).toEqual([
      { status: 200, contentType: "image/png" },
      { status: 200, contentType: "image/svg+xml" },
    ]);
  }
  for (const path of ["/favicon.png", "/favicon.svg"]) {
    const dimensions = await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, path);
    expect(dimensions).toEqual({ width: 32, height: 32 });
  }
});
