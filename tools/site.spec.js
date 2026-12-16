const fs = require("fs");
const http = require("http");
const path = require("path");
const { pathToFileURL } = require("url");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "..");
const siteDir = path.join(root, "site");
const url = pathToFileURL(path.join(siteDir, "index.html")).href;
const reportPath = path.join(siteDir, "test-report.json");
const checks = [];
test.use({ channel: "chrome" });

function addCheck(name, passed, details = "") {
  checks.push({ name, status: passed ? "passed" : "failed", details });
}

async function verify(name, fn) {
  try {
    const details = await fn();
    addCheck(name, true, details || "");
  } catch (error) {
    addCheck(name, false, error.message);
    throw error;
  }
}

async function load(page) {
  await page.goto(url);
  await page.waitForSelector("#recordCount");
  await page.waitForSelector(".school-result-card");
}

async function text(page, selector) {
  return page.locator(selector).first().textContent();
}

async function activeSlideNumber(page) {
  const src = await page.locator(".slide.is-active img").getAttribute("src");
  return Number(src.match(/banner-(\d{2})\.jpg$/)?.[1]);
}

async function carouselTimeline(page) {
  const observations = [{ elapsed: 0, slide: await activeSlideNumber(page) }];
  const startedAt = Date.now();
  for (let index = 0; index < 2; index += 1) {
    await page.waitForTimeout(3100);
    observations.push({ elapsed: Date.now() - startedAt, slide: await activeSlideNumber(page) });
  }
  return observations;
}

async function startStaticServer() {
  const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
  };
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    if (pathname === "/favicon.ico") return response.writeHead(204).end();
    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const filePath = path.resolve(siteDir, relativePath);
    if (!filePath.startsWith(`${siteDir}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    fs.readFile(filePath, (error, contents) => {
      if (error) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream" });
      response.end(contents);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/index.html`,
  };
}

test.afterAll(async () => {
  const report = {
    generated_at: new Date().toISOString(),
    url,
    screenshots: [
      "site/screenshot-desktop.png",
      "site/screenshot-tablet.png",
      "site/screenshot-mobile-390.png",
      "site/screenshot-mobile-375.png",
    ],
    checks,
  };
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
});

for (const item of [
  ["desktop", { width: 1440, height: 1100 }],
  ["tablet", { width: 768, height: 1100 }],
  ["mobile-390", { width: 390, height: 950 }],
  ["mobile-375", { width: 375, height: 950 }],
]) {
  const [name, viewport] = item;

  test(`${name} responsive render`, async ({ browser }) => {
    const page = await browser.newPage({ viewport });
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    await load(page);
    if (name.startsWith("mobile")) {
      await page.locator("#schoolFilterToggle").click();
      await page.selectOption("#schoolCity", { label: "牡丹江" });
      await expect(page.locator(".result-collapse-toggle")).toHaveText("展开更多");
      await page.locator(".result-collapse-toggle").click();
      await expect(page.locator("#resultExportButton")).toBeVisible();
    }
    await page.screenshot({ path: path.join(siteDir, `screenshot-${name}.png`), fullPage: true });

    await verify(`${name}: carousel visibility matches the approved responsive behavior`, async () => {
      await expect(page.locator(".slider")).toBeVisible();
      const box = await page.locator(".slider").boundingBox();
      expect(box.width).toBeGreaterThan(0);
      expect(box.height).toBeGreaterThan(100);
      if (name.startsWith("mobile")) {
        const poster = page.locator(".slide.is-active img");
        await checkBounds(poster);
        const image = await poster.boundingBox();
        expect(image.width / image.height).toBeCloseTo(8 / 3, 1);
        const controls = page.locator(".slide-btn.prev, .slide-btn.next, .dots .dot");
        await expect(controls).toHaveCount(12);
        const occupied = [image];
        for (const control of await controls.all()) {
          await checkBounds(control);
          const rect = await control.boundingBox();
          for (const other of occupied) {
            const dx = Math.min(rect.x + rect.width, other.x + other.width) - Math.max(rect.x, other.x);
            const dy = Math.min(rect.y + rect.height, other.y + other.height) - Math.max(rect.y, other.y);
            expect(Math.min(dx, dy), "carousel controls must not cover the poster or each other").toBeLessThanOrEqual(1);
          }
          occupied.push(rect);
        }
      }
      return `size=${Math.round(box.width)}x${Math.round(box.height)}`;
    });

    await verify(`${name}: no page-level horizontal overflow`, async () => {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      return `overflow=${overflow}`;
    });

    await verify(`${name}: no console errors`, async () => {
      expect(consoleErrors).toEqual([]);
      return "clean console";
    });

    await verify(`${name}: current data summary renders`, async () => {
      const count = await text(page, "#recordCount");
      expect(count).toBe("432 个");
      return count;
    });

    await page.close();
  });
}

test("core interactions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await load(page);

  await verify("default result count is 881", async () => {
    const count = await text(page, "#resultCount");
    expect(count).toBe("881 条可报方向");
    return count;
  });

  await verify("default grouped results include 2026 single-plan column", async () => {
    await expect(page.locator(".result-groups")).toBeVisible();
    const headers = await page.locator(".school-result-card table").first().locator("thead th").allTextContents();
    const planIndex = headers.indexOf("2026计划");
    const singlePlanIndex = headers.indexOf("2026单列");
    const scoreIndex = headers.indexOf("2026分数");
    expect(planIndex).toBeGreaterThanOrEqual(0);
    expect(singlePlanIndex).toBe(planIndex + 1);
    expect(scoreIndex).toBe(singlePlanIndex + 1);
    return headers.join(" | ");
  });

  await verify("flat results sort by selected score when grouping is off", async () => {
    await page.click('label[for="resultGroupToggle"]');
    await page.waitForSelector(".flat-result-card");
    await expect(page.locator("#resultSortSelect")).toBeVisible();
    await expect(page.locator(".result-groups")).toHaveCount(0);
    const headers = await page.locator(".flat-result-card table thead th").allTextContents();
    expect(headers.slice(0, 7)).toEqual([
      "院校名称",
      "招生专业",
      "代码",
      "2026类别",
      "2026计划",
      "2026单列",
      "2026分数",
    ]);
    const scores = await page.locator(".flat-result-card tbody tr .score-2026").evaluateAll((cells) =>
      cells
        .slice(0, 12)
        .map((cell) => Number(cell.textContent.trim()))
        .filter((value) => Number.isFinite(value)),
    );
    expect(scores.length).toBeGreaterThan(1);
    for (let index = 1; index < scores.length; index += 1) {
      expect(scores[index]).toBeLessThanOrEqual(scores[index - 1]);
    }
    await page.selectOption("#resultSortSelect", "score_2026_asc");
    const ascScores = await page.locator(".flat-result-card tbody tr .score-2026").evaluateAll((cells) =>
      cells
        .slice(0, 12)
        .map((cell) => Number(cell.textContent.trim()))
        .filter((value) => Number.isFinite(value)),
    );
    expect(ascScores.length).toBeGreaterThan(1);
    for (let index = 1; index < ascScores.length; index += 1) {
      expect(ascScores[index]).toBeGreaterThanOrEqual(ascScores[index - 1]);
    }
    await page.click('label[for="resultGroupToggle"]');
    await page.waitForSelector(".result-groups");
    await expect(page.locator("#resultSortSelect")).toBeHidden();
    return `desc=${scores.slice(0, 3).join(",")} asc=${ascScores.slice(0, 3).join(",")}`;
  });

  await verify("school keyword search returns results", async () => {
    await page.fill("#schoolKeyword", "哈尔滨师范大学");
    await page.click("#schoolSearchBtn");
    await page.waitForSelector(".school-result-card");
    const count = await text(page, "#resultCount");
    expect(Number(count.replace(/\D/g, ""))).toBeGreaterThan(0);
    return count;
  });

  await verify("junior major search maps to recruit directions", async () => {
    await page.fill("#schoolKeyword", "软件技术");
    await page.click("#schoolSearchBtn");
    await page.waitForSelector(".school-result-card");
    const resultText = await text(page, "#resultArea");
    expect(resultText).toContain("计算机");
    expect(resultText).toContain("专科对照");
    return "软件技术 -> 计算机类可报方向";
  });

  await verify("year and score filters return filtered rows", async () => {
    await page.selectOption("#schoolYear", "2025");
    await page.fill("#scoreMin", "260");
    await page.click("#schoolSearchBtn");
    await page.waitForSelector(".school-result-card");
    const subtitle = await text(page, "#resultSubtitle");
    expect(subtitle).toContain("2025");
    return subtitle;
  });

  await verify("search suggestion opens with matches", async () => {
    await page.fill("#schoolKeyword", "护理");
    await page.waitForSelector(".suggestions.is-open .suggestion-item");
    const count = await page.locator(".suggestions.is-open .suggestion-item").count();
    expect(count).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    return `suggestions=${count}`;
  });

  await verify("recommend tab renders tier groups", async () => {
    await page.click('[data-tab="recommend"]');
    await page.fill("#myScore", "260");
    await page.fill("#recommendMajor", "计算机科学与技术");
    await page.click("#recommendBtn");
    await page.waitForSelector(".tier-card");
    const count = await page.locator(".tier-card").count();
    expect(count).toBe(3);
    return `tierCards=${count}`;
  });

  await verify("target major tab renders target cards", async () => {
    await page.click('[data-tab="target"]');
    await page.fill("#targetMajor", "护理学");
    await page.click("#targetBtn");
    await page.waitForSelector(".target-card");
    const count = await page.locator(".target-card").count();
    expect(count).toBe(3);
    return `targetCards=${count}`;
  });

  await verify("mapping tab renders interim searchable clues", async () => {
    await page.click('[data-tab="mapping"]');
    await page.fill("#mappingMajor", "计算机");
    await page.click("#mappingBtn");
    await page.waitForSelector(".mapping-summary");
    await page.waitForSelector(".school-result-card");
    const title = await text(page, "#resultTitle");
    expect(title).toContain("专本对照");
    return title;
  });

  await verify("carousel uses ten ordered WebP banners with JPEG fallbacks", async () => {
    const expectedWebp = Array.from(
      { length: 10 },
      (_, index) => `./assets/student-success-banner-${String(index + 1).padStart(2, "0")}.webp`,
    );
    const expectedJpeg = expectedWebp.map((src) => src.replace(".webp", ".jpg"));
    const sources = await page.locator(".slide picture source[type='image/webp']").evaluateAll((items) =>
      items.map((item) => item.getAttribute("srcset")),
    );
    const images = await page.locator(".slide picture img").evaluateAll(async (items) => {
      await Promise.all(items.map((item) => item.decode()));
      return items.map((item) => ({
        src: item.getAttribute("src"),
        currentSrc: item.currentSrc,
        width: item.naturalWidth,
        height: item.naturalHeight,
        loading: item.getAttribute("loading"),
      }));
    });
    expect(sources).toEqual(expectedWebp);
    expect(images.map((image) => image.src)).toEqual(expectedJpeg);
    expect(images).toHaveLength(10);
    expect(images.every((image) => image.currentSrc.endsWith(".webp"))).toBeTruthy();
    expect(images.every((image) => image.width === 1920 && image.height === 720)).toBeTruthy();
    expect(images.map((image) => image.loading)).toEqual(["eager", ...Array(9).fill("lazy")]);
    await expect(page.locator(".dot")).toHaveCount(10);
    return `slides=${images.length} order=01-10 format=webp dimensions=${images[0].width}x${images[0].height}`;
  });

  await verify("carousel controls preserve order and wrap from ten to one after 3000ms", async () => {
    await page.locator(".dot").first().click();
    await page.locator(".slide-btn.next").click();
    await expect(page.locator(".slide.is-active img")).toHaveAttribute("src", /student-success-banner-02\.jpg$/);
    await page.locator(".slide-btn.prev").click();
    await expect(page.locator(".slide.is-active img")).toHaveAttribute("src", /student-success-banner-01\.jpg$/);

    await page.locator(".dot").nth(9).click();
    await expect(page.locator(".slide.is-active img")).toHaveAttribute("src", /student-success-banner-10\.jpg$/);
    await page.locator(".brand").hover();
    await page.locator(".brand").focus();
    await page.waitForTimeout(3200);
    await expect(page.locator(".slide.is-active img")).toHaveAttribute("src", /student-success-banner-01\.jpg$/);
    return "next/prev preserve order; autoplay wraps 10 -> 1 at 3000ms";
  });

  await verify("floating appointment button is removed", async () => {
    const count = await page.locator(".floating-appointment").count();
    expect(count).toBe(0);
    return `floatingAppointment=${count}`;
  });

  await verify("appointment links are removed", async () => {
    const count = await page.locator("[data-appointment]").count();
    expect(count).toBe(0);
    return `appointmentLinks=${count}`;
  });

  await verify("visible appointment copy is removed", async () => {
    const visibleText = await page.locator("body").innerText();
    expect(visibleText).not.toContain("预约试听");
    return "no visible appointment copy";
  });

  await verify("campus map links are present", async () => {
    const count = await page.locator(".map-link").count();
    expect(count).toBe(3);
    return `mapLinks=${count}`;
  });

  await verify("campus map links use exact coordinates", async () => {
    const hrefs = await page.locator(".map-link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(hrefs.join("\n")).toContain("126.610622,45.72429");
    expect(hrefs.join("\n")).toContain("126.550362,45.870711");
    expect(hrefs.join("\n")).toContain("126.490883,45.876704");
    expect(hrefs.every((href) => href.includes("uri.amap.com/marker"))).toBeTruthy();
    return "3 precise GCJ02 marker links";
  });

  await verify("campus navigation links are present", async () => {
    const count = await page.locator(".nav-link").count();
    expect(count).toBe(3);
    return `navigationLinks=${count}`;
  });

  await verify("campus map previews are present", async () => {
    const count = await page.locator(".map-preview").count();
    expect(count).toBe(3);
    return `mapPreviews=${count}`;
  });
});

test("search field semantics keep numeric categories exact and mapping reasons scoped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await load(page);

  await page.fill("#schoolKeyword", "39");
  await page.click("#schoolSearchBtn");
  await expect(page.locator("#resultCount")).toHaveText("7 条可报方向");
  const categoryCodes = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(categoryCodes.every((code) => code === "39")).toBeTruthy();

  await page.fill("#schoolKeyword", "18");
  await page.click("#schoolSearchBtn");
  const category18 = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(category18.every((code) => code === "18")).toBeTruthy();

  await page.fill("#schoolKeyword", "9");
  await page.click("#schoolSearchBtn");
  const category09 = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  await page.fill("#schoolKeyword", "09");
  await page.click("#schoolSearchBtn");
  const category09Padded = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(category09).toEqual(category09Padded);
  expect(category09.every((code) => code === "09")).toBeTruthy();

  await page.fill("#schoolKeyword", "3");
  await page.click("#schoolSearchBtn");
  const category03 = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(category03.every((code) => code === "03")).toBeTruthy();

  await page.fill("#schoolKeyword", "黑龙江中医药大学 39");
  await page.click("#schoolSearchBtn");
  const schoolAndCategory = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(schoolAndCategory).toEqual(["39"]);

  await page.click('[data-tab="mapping"]');
  await page.fill("#mappingMajor", "39");
  await page.click("#mappingBtn");
  await expect(page.locator("#resultCount")).toHaveText("7 条可报方向");
  const mappingCodes = await page.locator(".school-result-card .code-pill").evaluateAll((items) =>
    items.map((item) => item.textContent.trim()),
  );
  expect(mappingCodes.every((code) => code === "39")).toBeTruthy();
  const mappingReasons = await page.locator(".school-result-card").allTextContents();
  expect(mappingReasons.join("\n")).toMatch(/护理|助产/);
  expect(mappingReasons.join("\n")).not.toMatch(/软件技术|计算机网络技术/);
});

async function searchCodes(page, keyword, mapping = false) {
  await page.fill(mapping ? "#mappingMajor" : "#schoolKeyword", keyword);
  await page.click(mapping ? "#mappingBtn" : "#schoolSearchBtn");
  return page.locator(".school-result-card .code-pill").allTextContents();
}

test("2027 mapping coverage and changed codes", async ({ page }) => {
  await load(page);
  await verify("2027 coverage and changed codes in both searches", async () => {
    const coverage = await page.evaluate(() => {
      const { mappings, coursesByCategory } = window.HLJZSB_DATA;
      const distinct = key => new Set(mappings.map(row => row[key])).size;
      return [mappings.length, distinct("junior_school_code"), distinct("junior_major_name"),
        distinct("category_code"), Object.keys(coursesByCategory).length];
    });
    expect(coverage).toEqual([2261, 47, 566, 50, 54]);
    for (const mapping of [false, true]) {
      if (mapping) await page.click('[data-tab="mapping"]');
      for (const [major, code] of [["分析检验技术", "15"], ["网络施工与管理", "18"]]) {
        expect([...new Set(await searchCodes(page, major, mapping))]).toEqual([code]);
      }
    }
  });
});

async function checkBounds(locator) {
  await expect(locator).toBeVisible();
  expect(await locator.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.left >= -1 && rect.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
  })).toBe(true);
}

async function bookCsv(page, panel) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    panel.getByRole("button", { name: /导出|下载/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  const text = await fs.promises.readFile(await download.path(), "utf8");
  const [header, ...rows] = text.trim().split(/\r?\n/);
  expect(header).toBe('"课程类型","类别代码","类别名称","科目码","科目名称","教材"');
  return rows;
}

async function expectArtBook(results) {
  await expect(results).toContainText(/\[20\]\s*艺术概论/);
  await expect(results.locator("article")).toHaveCount(1);
  await expect(results).toContainText("美术学");
  await expect(results).toContainText(/《艺术学概论》\s*（第三版）\s*彭吉象/);
}

test("2027 books distinguish category, subject, foreign language and textbook searches", async ({ page }) => {
  await load(page);
  await page.click('[data-tab="books"]');
  const panel = page.locator("#booksPanel");
  const results = panel.locator("#booksResults");
  const reset = panel.getByRole("button", { name: /重置/ });
  async function query(label, value) {
    await reset.click();
    await panel.getByLabel(label).fill(value);
    await panel.getByRole("button", { name: /查询|搜索/ }).click();
  }
  await verify("2027 books: 54 categories and three languages", async () => {
    await expect(panel).toBeVisible();
    await expect(panel.locator("#booksCount")).toContainText("2027 · 20 门科目 · 54 个类别");
    const titles = await results.locator("article h3").allTextContents();
    const codes = titles.map(title => title.match(/\[(\d{2})\]/)?.[1]);
    expect([...new Set(codes)].sort()).toEqual(
      Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, "0")));
    const professional = await bookCsv(page, panel);
    expect(professional.map(row => row.match(/^"专业基础课","(\d{2})",/)?.[1])).toEqual(
      Array.from({ length: 54 }, (_, i) => String(i + 1).padStart(2, "0")));
    await panel.locator("#booksForeign").click();
    await expect(panel.locator("#booksCategory")).toBeHidden();
    await expect(results.locator("article")).toHaveCount(3);
    const rows = await bookCsv(page, panel);
    expect(rows).toHaveLength(3);
    expect(rows.filter(row => /基础(?:英语|日语|俄语)/.test(row))).toHaveLength(3);
    for (const language of ["基础英语", "基础日语", "基础俄语"]) {
      expect(rows.filter(row => row.includes(language))).toHaveLength(1);
    }
    await panel.locator("#booksProfessional").click();
  });
  await verify("2027 books: category 51, category 20 and subject 20", async () => {
    await query(/类别代码/, "1");
    await expect(panel.locator("#booksCategory")).toHaveValue("01");
    await expect(results).toContainText("01 财政学、金融学");
    const single = await bookCsv(page, panel);
    await query(/类别代码/, "01");
    expect(await bookCsv(page, panel)).toEqual(single);
    await query(/类别代码/, "美术学");
    await expectArtBook(results);
    await query(/类别代码/, "51");
    await expectArtBook(results);
    const art = await bookCsv(page, panel);
    expect(art).toHaveLength(1);
    expect(art[0]).toContain('"专业基础课","51","美术学","20","艺术概论","《艺术学概论》（第三版）彭吉象');
    await query(/类别代码/, "20");
    await expect(results).toContainText(/\[10\]\s*高等数学/);
    await expect(results).not.toContainText("艺术概论");
    await expect(results.locator("article")).toHaveCount(1);
    await expect(results).toContainText("20 交通运输、车辆工程");
    await query(/科目代码|科目码/, "20");
    await expectArtBook(results);
    const peers = await bookCsv(page, panel);
    expect(peers).toHaveLength(3);
    for (const code of ["51", "52", "53"]) {
      await expect(results.locator("article p")).toContainText(code);
      expect(peers.filter(row => row.startsWith('"专业基础课","' + code + '",'))).toHaveLength(1);
    }
    expect(peers.every(row => row.includes("艺术概论"))).toBe(true);
    await query(/科目码/, "[20]");
    await expectArtBook(results);
    expect(await bookCsv(page, panel)).toEqual(peers);
    await panel.locator("#booksAll").click();
    await expect(panel.locator("#booksCode")).toHaveValue("");
    expect(await bookCsv(page, panel)).toHaveLength(54);
  });
  await verify("2027 books: language, textbook keyword, empty state and reset", async () => {
    await panel.locator("#booksForeign").click();
    await query(/关键词|关键字/, "基础俄语");
    await expect(results).toContainText("基础俄语");
    const russian = await bookCsv(page, panel);
    expect(russian).toHaveLength(1);
    expect(russian[0]).toContain('"基础俄语"');
    await panel.locator("#booksProfessional").click();
    await query(/关键词|关键字/, "艺术学概论");
    await expectArtBook(results);
    expect(await bookCsv(page, panel)).toHaveLength(3);
    await query(/关键词|关键字/, "不存在的教材XYZ987");
    await expect(results).toContainText(/暂无|没有|未找到|无匹配|无结果/);
    await expect(results).not.toContainText("彭吉象");
    await expect(panel.getByRole("button", { name: /导出|下载/ })).toBeDisabled();
    await reset.click();
    await expect(panel.getByLabel(/关键词|关键字/)).toHaveValue("");
    await expect(panel.locator("#booksCount")).toContainText("54 个类别");
    expect(await bookCsv(page, panel)).toHaveLength(54);
  });
});

for (const width of [1440, 390, 375]) {
  test("six query tabs and school to books round trip at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await load(page);
    await verify(width + ": six visible tabs and preserved school query", async () => {
      const tabs = page.locator(".tabs [data-tab]");
      await expect(tabs).toHaveCount(6);
      await checkBounds(page.locator(".tabs"));
      for (const tab of await tabs.all()) {
        await checkBounds(tab);
        await checkBounds(tab.locator("strong"));
        expect(await tab.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      }
      expect(await searchCodes(page, "51")).toEqual(Array(33).fill("51"));
      const link = page.locator('#categoryContext [data-book-code="51"]');
      await checkBounds(link);
      await link.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await link.focus();
      const before = await page.evaluate(() => [window.scrollX, window.scrollY]);
      expect(before[1]).toBeGreaterThan(0);
      await link.click();
      const panel = page.locator("#booksPanel");
      await checkBounds(panel);
      await expect(panel.locator("#booksProfessional")).toHaveAttribute("aria-pressed", "true");
      await expect(panel.locator("#booksBack")).toBeFocused();
      await expect(panel.locator("#booksCategory")).toHaveValue("51");
      await expectArtBook(panel.locator("#booksResults"));
      await checkBounds(panel.locator("#booksResults article"));
      await panel.locator("#booksBack").click();
      await expect(panel).toBeHidden();
      await expect(link).toBeFocused();
      await expect.poll(() => page.evaluate(() => [window.scrollX, window.scrollY])).toEqual(before);
      await expect(page.locator("#schoolKeyword")).toHaveValue("51");
      await expect(page.locator(".school-result-card .code-pill")).toHaveText(Array(33).fill("51"));
      await checkBounds(link);
    });
  });
}

async function checkRankColumns(results) {
  const headers = results.locator("thead th");
  await expect(headers).toHaveText(["分数", "本段人数", "累计人数"]);
  // Sample both rows together so smooth scrolling cannot shift individual measurements.
  const bands = await results.evaluate(root =>
    ["thead th", "tbody td"].map(selector =>
      Array.from(root.querySelectorAll(selector), el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = el.getBoundingClientRect();
        const lines = [...range.getClientRects()].filter(r => r.width && r.height);
        return { lines: lines.length, visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
          inside: lines.every(r => r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1),
          left: box.left, right: box.right, top: lines[0]?.top, bottom: lines[0]?.bottom };
      })));
  for (const row of bands) {
    for (const [index, text] of row.entries()) {
      expect(text).toMatchObject({ lines: 1, visible: true, inside: true });
      const width = results.page().viewportSize().width;
      expect(text.left).toBeGreaterThanOrEqual(-1);
      expect(text.right).toBeLessThanOrEqual(width + 1);
      if (index) expect(text.left).toBeGreaterThanOrEqual(row[index - 1].right - 1);
    }
    expect(row).toHaveLength(3);
    expect(Math.max(...row.map(r => r.top))).toBeLessThan(Math.min(...row.map(r => r.bottom)));
  }
  for (const [i, header] of bands[0].entries()) {
    const value = bands[1][i];
    expect(value.top).toBeGreaterThanOrEqual(header.bottom);
    expect(Math.abs(value.left - header.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(value.right - header.right)).toBeLessThanOrEqual(1);
  }
}

for (const width of [1440, 390, 375]) {
  test("course peers and historical overlap at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await load(page);
    await verify(width + ": course peers are not interchangeable", async () => {
      expect(await searchCodes(page, "51")).toEqual(Array(33).fill("51"));
      const course = page.locator(".results-section #categoryContext .course-context");
      await checkBounds(course);
      for (const token of ["2027", "51", "艺术概论", "52", "53", "不代表可以互报"]) {
        await expect(course).toContainText(token);
      }
      const rows = page.locator(".school-result-card tbody tr");
      const cross = rows.locator(".cross-codes");
      await expect(cross).toHaveCount(30);
      for (const note of await cross.allTextContents()) expect(note).toMatch(/2026.*另招：53$/);
      const exceptions = rows.filter({ hasText: /美术学（师范类）|绘画/ });
      await expect(exceptions).toHaveCount(3);
      await expect(exceptions.locator(".cross-codes")).toHaveCount(0);
      expect(await searchCodes(page, "52")).toEqual(Array(8).fill("52"));
      await expect(cross).toHaveCount(0);
      await expect(course).toContainText("52 音乐");
    });
  });

  test("long historical code list at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await load(page);
    await verify(width + ": all 14 other codes fit the major cell", async () => {
      expect(await searchCodes(page, "黑龙江工商学院 机械电子工程 13")).toEqual(["13"]);
      const note = page.locator(".school-result-card .col-major .cross-codes");
      await checkBounds(note);
      expect((await note.innerText()).match(/\b\d{2}\b/g)).toEqual(
        "14 17 18 19 20 21 24 25 26 27 28 29 31 32".split(" "));
      const fits = await note.evaluate(el => {
        const cell = el.closest("td");
        const bounds = cell.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()].filter(r => r.width && r.height);
        return lines.length > 0 && el.scrollHeight <= el.clientHeight + 1 &&
          lines.every(r => r.left >= bounds.left - 1 && r.right <= bounds.right + 1 &&
            r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1);
      });
      expect(fits).toBe(true);
    });
  });

  test("2026 ranks and CSV at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await load(page);
    await page.click('[data-tab="ranks"]');
    const results = page.locator("#rankResults");
    const save = results.locator("#rankCsv");
    for (const [group, count, total] of [["普通", "3", "243"], ["特殊", "1", "1"]]) {
      await verify(width + ": " + group + " 51/182", async () => {
        await page.selectOption("#rankGroup", { label: group });
        await page.fill("#rankCode", "51");
        await page.fill("#rankScore", "182");
        await page.click("#rankSearch");
        for (const id of ["Panel", "Group", "Code", "Score", "Search", "Results", "Csv"]) {
          await checkBounds(page.locator("#rank" + id));
        }
        await expect(results.locator("#rankTitle")).toContainText("2026 · " + group + " · 51 · 美术学");
        await expect(results.locator("tbody td")).toHaveText(["182", count, total]);
        await checkRankColumns(results);
        const [file] = await Promise.all([page.waitForEvent("download"), save.click()]);
        expect(file.suggestedFilename()).toBe("2026一分一段-" + group + "-51.csv");
        const csv = await fs.promises.readFile(await file.path(), "utf8");
        const fields = [group, "51", "美术学", "182", count, total];
        expect(csv.trim().split(/\r?\n/).slice(1)).toEqual([fields.map(v => '"' + v + '"').join(",")]);
      });
    }
    await verify(width + ": missing special category 30 does not borrow ordinary rows", async () => {
      await page.fill("#rankScore", "");
      await page.fill("#rankCode", "30");
      await page.selectOption("#rankGroup", "ordinary");
      await page.click("#rankSearch");
      await expect(results.locator("tbody tr").first()).toBeVisible();
      await page.selectOption("#rankGroup", "special");
      await page.click("#rankSearch");
      await expect(results).toContainText("该考生类型无此类别记录");
      await expect(results.locator("tbody tr")).toHaveCount(0);
      await expect(save).toBeDisabled();
      await checkBounds(results);
    });
  });
}

test("carousel autoplays with real time on file and static HTTP", async ({ browser }) => {
  const httpSite = await startStaticServer();
  try {
    for (const targetUrl of [url, httpSite.url]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const consoleErrors = [];
      page.on("console", (message) => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      page.on("pageerror", (error) => consoleErrors.push(error.message));
      await page.goto(targetUrl);
      await page.waitForSelector(".dot");
      const timeline = await carouselTimeline(page);
      expect(timeline.map((item) => item.slide)).toEqual([1, 2, 3]);
      expect(consoleErrors).toEqual([]);
      console.log(`AUTOPLAY ${targetUrl.startsWith("file:") ? "file" : "http"}: ${JSON.stringify(timeline)}`);
      await page.close();
    }
  } finally {
    await new Promise((resolve) => httpSite.server.close(resolve));
  }
});

test("carousel keeps autoplay under reduced motion", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto(url);
  await page.waitForSelector(".dot");
  const timeline = await carouselTimeline(page);
  expect(timeline.map((item) => item.slide)).toEqual([1, 2, 3]);
  console.log(`AUTOPLAY reduced-motion: ${JSON.stringify(timeline)}`);
  await page.close();
});

test("carousel resumes after pointer and focus interactions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.waitForSelector(".dot");

  await page.locator(".slider").hover();
  const hoveredSlide = await activeSlideNumber(page);
  await page.waitForTimeout(3200);
  expect(await activeSlideNumber(page)).toBe(hoveredSlide);
  await page.locator(".brand").hover();
  await page.waitForTimeout(3100);
  expect(await activeSlideNumber(page)).toBe((hoveredSlide % 10) + 1);

  await page.locator(".dot").first().focus();
  await page.keyboard.press("Enter");
  await page.locator(".slide-btn.next").focus();
  await page.keyboard.press("Enter");
  expect(await activeSlideNumber(page)).toBe(2);
  await page.waitForTimeout(3100);
  expect(await activeSlideNumber(page)).toBe(3);
});

test("carousel next and previous transitions slide one image over a stationary image", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.waitForSelector(".dot");
  const slider = await page.locator(".slider").boundingBox();

  await page.locator(".slide-btn.next").click();
  await page.waitForTimeout(80);
  const forward = await page.locator(".slide").evaluateAll((slides) =>
    slides.slice(0, 2).map((slide) => {
      const rect = slide.getBoundingClientRect();
      const style = getComputedStyle(slide);
      return {
        left: rect.left,
        opacity: Number(style.opacity),
        transform: style.transform,
        duration: style.transitionDuration,
        easing: style.transitionTimingFunction,
      };
    }),
  );
  expect(Math.abs(forward[0].left - slider.x)).toBeLessThan(3);
  expect(forward[1].left).toBeGreaterThan(slider.x + slider.width * 0.15);
  expect(forward.map((slide) => slide.opacity)).toEqual([1, 1]);
  expect(forward[1].duration).toBe("0.52s");
  expect(forward[1].easing).toBe("cubic-bezier(0.22, 1, 0.36, 1)");

  await page.waitForTimeout(700);
  await page.locator(".slide-btn.prev").click();
  await page.waitForTimeout(80);
  const backward = await page.locator(".slide").evaluateAll((slides) =>
    slides.slice(0, 2).map((slide) => {
      const rect = slide.getBoundingClientRect();
      const style = getComputedStyle(slide);
      return {
        left: rect.left,
        opacity: Number(style.opacity),
        transform: style.transform,
        duration: style.transitionDuration,
        easing: style.transitionTimingFunction,
      };
    }),
  );
  expect(Math.abs(backward[1].left - slider.x)).toBeLessThan(3);
  expect(backward[0].left).toBeLessThan(slider.x - slider.width * 0.15);
  expect(backward.map((slide) => slide.opacity)).toEqual([1, 1]);
  console.log(`MOTION forward=${JSON.stringify(forward)} backward=${JSON.stringify(backward)}`);
});

test("campus photo gallery is aligned, responsive, and lazy", async ({ browser }) => {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const desktopCampusRequests = [];
  desktop.on("request", (request) => {
    if (request.url().includes("/assets/campus/")) desktopCampusRequests.push(request.url());
  });
  await load(desktop);

  expect(await desktop.evaluate(() => {
    const photos = document.querySelector("#campusPhotos");
    const address = document.querySelector("#campus");
    return Boolean(photos && address && (photos.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING));
  })).toBeTruthy();
  await expect(desktop.locator(".campus-photo-grid")).toBeVisible();
  await expect(desktop.locator(".campus-photo-card")).toHaveCount(3);
  await expect(desktop.locator(".campus-photo-album")).toBeHidden();
  await expect(desktop.locator("#campusPhotosTitle")).toHaveText("校区相册");
  await expect(desktop.locator(".campus-photo-head > div > .eyebrow")).toHaveCount(0);
  await expect(desktop.locator(".campus-photo-head > div > p")).toHaveText("舒适环境助力高效备考");
  await desktop.locator(".campus-photo-section").scrollIntoViewIfNeeded();
  await desktop.locator(".campus-photo-card img").first().waitFor({ state: "visible" });
  await desktop.waitForTimeout(150);

  const cardGeometry = await desktop.locator(".campus-photo-card").evaluateAll((cards) =>
    cards.map((card) => {
      const image = card.querySelector("img").getBoundingClientRect();
      const box = card.getBoundingClientRect();
      return { imageHeight: image.height, cardHeight: box.height };
    }),
  );
  expect(Math.max(...cardGeometry.map((item) => item.imageHeight)) - Math.min(...cardGeometry.map((item) => item.imageHeight))).toBeLessThanOrEqual(1);
  expect(Math.max(...cardGeometry.map((item) => item.cardHeight)) - Math.min(...cardGeometry.map((item) => item.cardHeight))).toBeLessThanOrEqual(1);
  expect(await desktop.locator(".campus-photo-cover").evaluateAll((covers) =>
    covers.every((cover) => {
      const coverBox = cover.getBoundingClientRect();
      const imageBox = cover.querySelector("img").getBoundingClientRect();
      const labelBox = cover.querySelector(".campus-photo-cover-label").getBoundingClientRect();
      return Math.abs(coverBox.top - imageBox.top) <= 1
        && Math.abs(coverBox.bottom - imageBox.bottom) <= 1
        && labelBox.top >= coverBox.top
        && labelBox.bottom <= coverBox.bottom;
    }),
  )).toBeTruthy();
  expect(await desktop.locator(".campus-photo-card img").evaluateAll((images) => images.every((image) => image.loading === "lazy" && image.decoding === "async"))).toBeTruthy();
  expect(desktopCampusRequests.length).toBeLessThanOrEqual(4);

  await desktop.locator('[data-campus-photo-index="0"]').first().click();
  await expect(desktop.locator("#campusGalleryDialog")).toBeVisible();
  await expect(desktop.locator("#campusGalleryImage")).toHaveAttribute("src", /training-library-1600\.webp$/);
  await desktop.locator("[data-campus-gallery-next]").click();
  await expect(desktop.locator("#campusGalleryImage")).toHaveAttribute("src", /training-dorm-1600\.webp$/);
  await desktop.locator("[data-campus-gallery-close]").click();
  await expect(desktop.locator("#campusGalleryDialog")).toBeHidden();
  await desktop.close();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 950 } });
  await load(mobile);
  await mobile.locator(".campus-photo-section").scrollIntoViewIfNeeded();
  await expect(mobile.locator(".campus-photo-grid")).toBeHidden();
  await expect(mobile.locator(".campus-photo-album")).toBeVisible();
  await expect(mobile.locator(".campus-photo-album")).toHaveCount(1);
  await expect(mobile.locator("#campusPhotosTitle")).toHaveText("校区相册");
  const mobileHeroBox = await mobile.locator(".campus-photo-album-hero").boundingBox();
  expect(mobileHeroBox.height).toBeLessThanOrEqual(165);
  expect(mobileHeroBox.width / mobileHeroBox.height).toBeGreaterThanOrEqual(2);
  const mobileOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(mobileOverflow).toBeLessThanOrEqual(1);
  await mobile.locator(".campus-photo-album-hero").click();
  await expect(mobile.locator("#campusGalleryDialog")).toBeVisible();
  await expect(mobile.locator("#campusGalleryImage")).toHaveAttribute("src", /training-library-1600\.webp$/);
  await mobile.close();
});

test("result units collapse and reset on desktop and mobile", async ({ browser }) => {
  async function visibleCount(locator) {
    return locator.evaluateAll((items) => items.filter((item) => !item.hidden && item.getClientRects().length > 0).length);
  }

  async function groupedRowCounts(locator) {
    return locator.evaluateAll((cards) =>
      cards.map((card) => {
        const rows = [...card.querySelectorAll("tbody > tr")];
        return {
          total: rows.length,
          visible: rows.filter((row) => !row.hidden && row.getClientRects().length > 0).length,
        };
      }),
    );
  }

  for (const viewport of [{ width: 1440, height: 1100 }, { width: 390, height: 950 }]) {
    const page = await browser.newPage({ viewport });
    await load(page);

    const groupedUnits = page.locator(".result-groups > .school-result-card");
    const groupedTotal = await groupedUnits.count();
    expect(groupedTotal).toBeGreaterThan(3);
    expect(await visibleCount(groupedUnits)).toBe(1);
    const initialGroupedRows = await groupedRowCounts(groupedUnits);
    expect(initialGroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(initialGroupedRows[0].total);
    await expect(page.locator(".result-collapse-toggle")).toHaveText("展开更多");

    const buttonMetrics = await page.locator(".result-collapse-toggle").evaluate((button) => {
      const box = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return {
        width: box.width,
        height: box.height,
        fontSize: Number.parseFloat(style.fontSize),
        fontWeight: Number(style.fontWeight),
        borderRadius: Number.parseFloat(style.borderRadius),
      };
    });
    expect(buttonMetrics.height).toBe(46);
    expect(buttonMetrics.fontSize).toBeGreaterThanOrEqual(12);
    expect(buttonMetrics.fontSize).toBeLessThanOrEqual(14);
    expect(buttonMetrics.fontWeight).toBeGreaterThanOrEqual(500);
    expect(buttonMetrics.fontWeight).toBeLessThanOrEqual(700);
    expect(buttonMetrics.borderRadius).toBe(10);
    if (viewport.width > 767) {
      expect(buttonMetrics.width).toBeGreaterThanOrEqual(160);
      expect(buttonMetrics.width).toBeLessThanOrEqual(168);
    } else {
      expect(buttonMetrics.width).toBeGreaterThan(250);
    }

    const collapsedSpacing = await page.locator(".result-collapse-controls").evaluate((controls) => {
      const button = controls.querySelector(".result-collapse-toggle").getBoundingClientRect();
      const note = controls.nextElementSibling?.matches(".empty-state")
        ? controls.nextElementSibling.getBoundingClientRect()
        : null;
      return note ? note.top - button.bottom : null;
    });
    expect(collapsedSpacing).not.toBeNull();
    expect(collapsedSpacing).toBeGreaterThanOrEqual(viewport.width > 767 ? 20 : 14);

    const animationDuration = await page.locator(".result-collapse-toggle").evaluate((button) => {
      const list = button.parentElement.previousElementSibling;
      button.click();
      return list.getAnimations()[0]?.effect.getTiming().duration || 0;
    });
    expect(animationDuration).toBeGreaterThanOrEqual(180);
    expect(animationDuration).toBeLessThanOrEqual(220);
    expect(await visibleCount(groupedUnits)).toBe(groupedTotal);
    const expandedGroupedRows = await groupedRowCounts(groupedUnits);
    expect(expandedGroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(
      expandedGroupedRows.reduce((sum, { total }) => sum + total, 0),
    );
    await expect(page.locator(".result-collapse-toggle")).toHaveText("收起更多");
    const expandedSpacing = await page.locator(".result-collapse-controls").evaluate((controls) => {
      const button = controls.querySelector(".result-collapse-toggle").getBoundingClientRect();
      const note = controls.nextElementSibling.getBoundingClientRect();
      return note.top - button.bottom;
    });
    expect(expandedSpacing).toBeGreaterThanOrEqual(viewport.width > 767 ? 20 : 14);

    await page.locator(".result-collapse-toggle").click();
    expect(await visibleCount(groupedUnits)).toBe(1);
    const collapsedGroupedRows = await groupedRowCounts(groupedUnits);
    expect(collapsedGroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(collapsedGroupedRows[0].total);
    await expect(page.locator("#resultTitle")).toBeFocused();

    await page.click('label[for="resultGroupToggle"]');
    await page.waitForSelector(".flat-result-card");
    const initialFlatUnits = page.locator(".flat-result-card tbody > tr");
    const initialFlatTotal = await initialFlatUnits.count();
    expect(initialFlatTotal).toBeGreaterThan(1);
    expect(await visibleCount(initialFlatUnits)).toBe(1);
    await expect(page.locator(".result-collapse-toggle")).toHaveCount(1);
    await page.click('label[for="resultGroupToggle"]');
    await page.waitForSelector(".result-groups");
    const regroupedRows = await groupedRowCounts(page.locator(".result-groups > .school-result-card"));
    expect(await visibleCount(page.locator(".result-groups > .school-result-card"))).toBe(1);
    expect(regroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(regroupedRows[0].total);

    await page.fill("#schoolKeyword", "哈尔滨师范大学");
    await page.click("#schoolSearchBtn");
    const singleGroupedUnits = page.locator(".result-groups > .school-result-card");
    await expect(singleGroupedUnits).toHaveCount(1);
    const singleGroupedRows = await groupedRowCounts(singleGroupedUnits);
    expect(singleGroupedRows.reduce((sum, { total }) => sum + total, 0)).toBeGreaterThan(3);
    await expect(page.locator(".result-collapse-toggle")).toHaveCount(0);
    expect(singleGroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(
      singleGroupedRows.reduce((sum, { total }) => sum + total, 0),
    );
    expect(await visibleCount(singleGroupedUnits)).toBe(1);

    await page.fill("#schoolKeyword", "大学");
    await page.click("#schoolSearchBtn");
    await expect(page.locator(".result-collapse-toggle")).toHaveText("展开更多");
    const filteredGroupedUnits = page.locator(".result-groups > .school-result-card");
    const filteredGroupedTotal = await filteredGroupedUnits.count();
    expect(filteredGroupedTotal).toBeGreaterThan(3);
    const filteredGroupedRows = await groupedRowCounts(filteredGroupedUnits);
    expect(await visibleCount(filteredGroupedUnits)).toBe(1);
    expect(filteredGroupedRows.reduce((sum, { visible }) => sum + visible, 0)).toBe(filteredGroupedRows[0].total);

    await page.click('label[for="resultGroupToggle"]');
    await page.waitForSelector(".flat-result-card");
    const flatUnits = page.locator(".flat-result-card tbody > tr");
    const flatTotal = await flatUnits.count();
    expect(flatTotal).toBeGreaterThan(3);
    expect(await visibleCount(flatUnits)).toBe(1);
    await expect(page.locator(".result-collapse-toggle")).toHaveAttribute("aria-expanded", "false");
    await page.locator(".result-collapse-toggle").click();
    expect(await visibleCount(flatUnits)).toBe(flatTotal);
    await expect(page.locator(".result-collapse-toggle")).toHaveAttribute("aria-expanded", "true");
    await page.selectOption("#resultSortSelect", "score_2026_asc");
    expect(await visibleCount(page.locator(".flat-result-card tbody > tr"))).toBe(1);
    await expect(page.locator(".result-collapse-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".result-collapse-toggle")).toHaveText("展开更多");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const reducedMotionAnimations = await page.locator(".result-collapse-toggle").evaluate((button) => {
      const list = button.parentElement.previousElementSibling;
      button.click();
      return list
        .getAnimations()
        .filter((animation) => Number(animation.effect?.getTiming().duration || 0) > 1)
        .length;
    });
    expect(reducedMotionAnimations).toBe(0);

    await page.close();
  }
});

test("mobile result download is the only table action in grouped and flat modes", async ({ browser }) => {
  for (const viewport of [{ width: 390, height: 950 }, { width: 375, height: 950 }]) {
    const page = await browser.newPage({ viewport });
    await load(page);
    const exportButton = page.locator("#resultExportButton");
    const toggle = page.locator(".result-collapse-toggle");

    await expect(toggle).toHaveText("展开更多");
    await expect(exportButton).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveText("收起更多");
    await expect(exportButton).toBeVisible();
    await expect(exportButton).toHaveText("下载结果表格");
    await expect(page.locator("#resultTablePreview")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("查看结果表格");
    const groupedGeometry = await page.locator(".result-collapse-controls").evaluate((controls) => {
      const buttons = [...controls.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
      return { count: buttons.length, sameLine: Math.abs(buttons[0].top - buttons[1].top) <= 1, widthDiff: Math.abs(buttons[0].width - buttons[1].width), overflow: controls.scrollWidth - controls.clientWidth };
    });
    expect(groupedGeometry).toEqual({ count: 2, sameLine: true, widthDiff: 0, overflow: 0 });
    await toggle.click();
    await expect(exportButton).toBeHidden();

    await page.click('label[for="resultGroupToggle"]');
    await expect(page.locator(".flat-result-card")).toBeVisible();
    await expect(exportButton).toBeHidden();
    await page.locator(".result-collapse-toggle").click();
    await expect(exportButton).toBeVisible();
    await page.selectOption("#resultSortSelect", "score_2026_asc");
    await expect(page.locator(".result-collapse-toggle")).toHaveText("展开更多");
    await expect(exportButton).toBeHidden();
    await page.locator(".result-collapse-toggle").click();
    await expect(exportButton).toBeVisible();
    await page.close();
  }
});

test("mobile result download is available immediately when all results already fit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 950 });
  await load(page);
  await page.fill("#schoolKeyword", "哈尔滨师范大学");
  await page.click("#schoolSearchBtn");
  await expect(page.locator(".result-collapse-toggle")).toHaveCount(0);
  await expect(page.locator("#resultExportButton")).toBeVisible();
  const metrics = await page.locator("#resultExportButton").evaluate((button) => {
    const box = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return { height: box.height, width: box.width, radius: Number.parseFloat(style.borderRadius), fontSize: Number.parseFloat(style.fontSize) };
  });
  expect(metrics.height).toBe(46);
  expect(metrics.width).toBeGreaterThan(250);
  expect(metrics.radius).toBe(10);
  expect(metrics.fontSize).toBeGreaterThanOrEqual(12);
});

test("result download never appears on desktop or empty results", async ({ browser }) => {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  await load(desktop);
  await expect(desktop.locator("#resultExportButton")).toHaveCount(0);
  await desktop.close();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 950 } });
  await load(mobile);
  await mobile.fill("#schoolKeyword", "不存在的院校关键词");
  await mobile.click("#schoolSearchBtn");
  await expect(mobile.locator("#resultExportButton")).toHaveCount(0);
  await mobile.close();
});

function readZipEntries(buffer) {
  const directory = buffer.lastIndexOf(Buffer.from("PK\x05\x06"));
  expect(directory).toBeGreaterThanOrEqual(0);
  const entries = new Map();
  const count = buffer.readUInt16LE(directory + 10);
  let offset = buffer.readUInt32LE(directory + 16);
  for (let index = 0; index < count; index += 1) {
    expect(buffer.toString("ascii", offset, offset + 4)).toBe("PK\x01\x02");
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    entries.set(name, buffer.subarray(localOffset + 30 + localNameLength + localExtraLength, localOffset + 30 + localNameLength + localExtraLength + compressedSize));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test("mobile downloads a real xlsx with complete current results", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 950 });
  await load(page);
  await page.locator(".result-collapse-toggle").click();
  const expected = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".school-result-card tbody > tr")];
    return {
      count: rows.length,
      samples: [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)].map((row) => [
        row.querySelector(".col-school strong")?.textContent.trim(),
        row.querySelector(".col-major strong")?.textContent.trim(),
        row.querySelector(".col-single-plan")?.textContent.trim(),
        row.querySelector(".col-course")?.textContent.trim(),
      ]),
    };
  });
  const download = page.waitForEvent("download");
  await page.locator("#resultExportButton").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/i);
  const bytes = await fs.promises.readFile(await file.path());
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("PK\x03\x04");
  const entries = readZipEntries(bytes);
  for (const name of ["[Content_Types].xml", "xl/workbook.xml", "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"]) expect(entries.has(name)).toBeTruthy();
  const workbook = entries.get("xl/workbook.xml").toString("utf8");
  expect(workbook).toContain("筛选条件与结果概览");
  expect(workbook).toContain("结果明细");
  const shared = entries.get("xl/sharedStrings.xml").toString("utf8");
  expect(shared).toContain("筛选条件与结果概览");
  expect(shared).toContain("2026单列");
  expect(shared).toContain("招生专业");
  expected.samples.flat().filter(Boolean).forEach((token) => expect(shared).toContain(token));
  const styles = entries.get("xl/styles.xml").toString("utf8");
  expect(styles).toContain('<fonts count="2">');
  expect(styles).toContain('<b/><sz val="11"/><color rgb="FF000000"/><name val="Microsoft YaHei"/>');
  expect(styles).toContain('<fills count="1"><fill><patternFill patternType="none"/></fill></fills>');
  expect(styles).toContain('<xf xfId="0" fontId="1" applyFont="1">');

  expect(entries.get("xl/worksheets/sheet1.xml").toString("utf8")).toContain('<row r="1" ht="24" customHeight="1"><c r="A1" t="s" s="1">');
  expect(entries.get("xl/worksheets/sheet2.xml").toString("utf8")).toContain('<row r="1"><c r="A1" t="s" s="1">');
  const detailSheet = entries.get("xl/worksheets/sheet2.xml").toString("utf8");
  expect((detailSheet.match(/<row /g) || []).length).toBe(expected.count + 1);
});

test("mobile falls back to a BOM CSV and protects formula-like filter values", async ({ page }) => {
  await page.addInitScript(() => {
    const createObjectURL = URL.createObjectURL.bind(URL);
    let calls = 0;
    URL.createObjectURL = (blob) => {
      calls += 1;
      if (calls === 1) throw new Error("xlsx unavailable");
      return createObjectURL(blob);
    };
  });
  await page.setViewportSize({ width: 390, height: 950 });
  await load(page);
  await page.locator(".result-collapse-toggle").click();
  await page.locator("#schoolKeyword").fill("=2+2");
  const download = page.waitForEvent("download");
  await page.locator("#resultExportButton").click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.csv$/i);
  const bytes = await fs.promises.readFile(await file.path());
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  const content = bytes.subarray(3).toString("utf8");
  expect(content).toContain("筛选条件与结果概览");
  expect(content).toContain("2026单列");
  expect(content).toContain("'=2+2");
  await expect(page.locator("#resultDownloadStatus")).toContainText("CSV");
});

test("flat mobile results download XLSX through file and static HTTP", async ({ browser }) => {
  const httpSite = await startStaticServer();
  try {
    for (const [targetUrl, viewport] of [[url, { width: 375, height: 950 }], [httpSite.url, { width: 390, height: 950 }]]) {
      const page = await browser.newPage({ viewport });
      await page.goto(targetUrl);
      await page.waitForSelector(".school-result-card");
      await page.click('label[for="resultGroupToggle"]');
      await page.locator(".result-collapse-toggle").click();
      const download = page.waitForEvent("download");
      await page.locator("#resultExportButton").click();
      const file = await download;
      const bytes = await fs.promises.readFile(await file.path());
      expect(file.suggestedFilename()).toMatch(/\.xlsx$/i);
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("PK\x03\x04");
      await page.close();
    }
  } finally {
    await new Promise((resolve) => httpSite.server.close(resolve));
  }
});
