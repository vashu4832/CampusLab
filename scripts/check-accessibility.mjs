import assert from "node:assert/strict";
import process from "node:process";
import { URL } from "node:url";
import { chromium } from "@playwright/test";

function luminance(rgb) {
  const channels = rgb
    .match(/\d+(?:\.\d+)?/g)
    .slice(0, 3)
    .map(Number)
    .map((c) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "msedge" } : {},
);
try {
  for (const colorScheme of ["dark", "light"]) {
    const page = await browser.newPage({
      colorScheme,
      viewport: { width: 390, height: 844 },
    });
    const network = [];
    page.on("response", (r) => {
      const path = new URL(r.url()).pathname;
      if (path === "/api/me" || path === "/api/auth/refresh")
        network.push([path, r.status()]);
    });
    await page.goto("http://127.0.0.1:15173");
    const email = page.getByRole("textbox", { name: "Institutional email" });
    try {
      await email.waitFor();
    } catch (error) {
      process.stderr.write(
        JSON.stringify({
          network,
          alertCount: await page.getByRole("alert").count(),
        }) + "\n",
      );
      throw error;
    }
    const tree = await page.locator("body").ariaSnapshot();
    for (const label of ["Institutional email", "Password", "Sign in"])
      assert.ok(tree.includes(label));
    await email.focus();
    await page.keyboard.press("Tab");
    assert.ok(
      await page
        .getByLabel("Password", { exact: true })
        .evaluate((el) => el === el.ownerDocument.activeElement),
    );
    await page.keyboard.press("Tab");
    assert.ok(
      await page
        .getByRole("button", { name: "Sign in" })
        .evaluate((el) => el === el.ownerDocument.activeElement),
    );
    const colors = await page
      .getByRole("button", { name: "Sign in" })
      .evaluate((el) => {
        const style = el.ownerDocument.defaultView.getComputedStyle(el);
        return [style.color, style.backgroundColor];
      });
    const [low, high] = colors.map(luminance).sort((a, b) => a - b);
    const ratio = (high + 0.05) / (low + 0.05);
    assert.ok(ratio >= 4.5, "Sign-in button text contrast " + ratio);
    assert.ok(
      await email.evaluate(
        (el) => el.ownerDocument.documentElement.scrollWidth <= 390,
      ),
    );
    process.stdout.write(
      JSON.stringify({
        colorScheme,
        signInContrast: ratio.toFixed(2),
        keyboard: true,
        accessibleNames: true,
        mobileWidth: 390,
      }) + "\n",
    );
    await page.close();
  }
} finally {
  await browser.close();
}
