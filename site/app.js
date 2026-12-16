const CONFIG = {
  maxRows: 160,
};

const DATA = window.HLJZSB_DATA || {
  records: [],
  mappings: [],
  schools: [],
  majors: [],
  cities: [],
  school_types: [],
  junior_majors: [],
  junior_schools: [],
};

const resultState = {
  groupBySchool: true,
  scoreSort: "score_2026_desc",
  expanded: false,
  items: [],
  filters: {},
  prependHtml: "",
};

const campuses = [
  {
    name: "新东方考研四六级专升本（哈尔滨学府校区）",
    address: "黑龙江省哈尔滨市南岗区西大直街552号4-5层",
    lng: 126.610622,
    lat: 45.72429,
  },
  {
    name: "新东方考研四六级专升本（哈尔滨江北校区）",
    address: "黑龙江省哈尔滨市呼兰区学院路二道街98号志华商城一楼",
    lng: 126.550362,
    lat: 45.870711,
  },
  {
    name: "黑龙江财经学院（新东方集训营基地）",
    address: "黑龙江省哈尔滨市呼兰区利民开发区学院路1230号",
    lng: 126.490883,
    lat: 45.876704,
  },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[（）]/g, (match) => (match === "（" ? "(" : ")"))
    .replace(/[，、；;：:]/g, ",")
    .replace(/[＋+]/g, "+")
    .replace(/\s+/g, "")
    .trim();
}

function tokenize(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return [];
  const parts = raw.split(/[\s,，、/\\|]+/).map((item) => item.trim()).filter(Boolean);
  return parts.length ? parts : [raw];
}

function codeLike(value) {
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) ? text.padStart(2, "0") : text;
}

function isNumericToken(value) {
  return /^\d+$/.test(String(value ?? "").trim());
}

function toNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function display(value) {
  return value === null || value === undefined || value === "" ? "-" : value;
}

function initLayoutMode() {
  const mobileUserAgent = /Android|iPhone|iPod|Mobile|MicroMessenger|Windows Phone/i.test(navigator.userAgent);
  const narrowViewport = window.matchMedia("(max-width: 767px)").matches;
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  const isMobileLayout = narrowViewport || mobileUserAgent || (coarsePointer && noHover);

  document.documentElement.dataset.layout = isMobileLayout ? "mobile" : "desktop";
}

function isMobileLayout() {
  return document.documentElement.dataset.layout === "mobile";
}

function scoreValue(record, year) {
  return toNumber(record[`score_${year}`]);
}

function yearPlan(record, year) {
  return record[`plan_${year}`];
}

function bestScore(record) {
  for (const year of [2026, 2025, 2024]) {
    const score = scoreValue(record, year);
    if (score !== null) return { year, score };
  }
  return null;
}

function effectiveScore(record, preferredYear = 2026) {
  const score = scoreValue(record, preferredYear);
  return score === null ? null : score;
}

function splitCategory(value) {
  return String(value ?? "")
    .split(/[、,，/+＋]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function includesValue(value, key) {
  return normalize(value).includes(normalize(key));
}

function uniqueList(values) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "zh-CN"));
}

function optionList(select, values, label) {
  select.innerHTML = "";
  select.append(new Option(label, ""));
  values.forEach((value) => select.append(new Option(value, value)));
}

const courses = DATA.coursesByCategory || {};
const programCodes = new Map();
for (const { program_key, category_code } of DATA.records) {
  if (!program_key || !category_code) continue;
  if (!programCodes.has(program_key)) programCodes.set(program_key, new Set());
  programCodes.get(program_key).add(category_code);
}

function otherCodes(record) {
  return [...(programCodes.get(record.program_key) || [])]
    .filter((code) => code !== record.category_code).sort().join('、');
}

function crossCodes(record) {
  const codes = otherCodes(record);
  return codes ? `<span class="cross-codes">2026 同校同专业另招：${codes}</span>` : '';
}

function showCategories(keyword, items, mappings) {
  const box = $('#categoryContext');
  if (!box) return;
  const tokens = tokenize(keyword);
  const codes = new Set();
  if (tokens.length) {
    for (const row of mappings || DATA.mappings) {
      if (mappings || tokens.every((token) => mappingMatchesToken(row, token))) codes.add(row.category_code);
    }
    for (const [code, course] of Object.entries(courses)) {
      if (tokens.every((token) => isNumericToken(token) ? codeLike(token) === code :
        includesValue(course.categoryName, token) || includesValue(course.name, token))) codes.add(code);
    }
    for (const { record } of items) {
      if (currentCourse(record)) codes.add(record.category_code);
    }
  }
  const entries = [...codes].sort().filter((code) => courses[code]);
  box.hidden = !entries.length;
  const content = entries.map((code) => {
    const course = courses[code];
    const peers = Object.entries(courses)
      .filter(([key, value]) => key !== code && course.code && value.code === course.code)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key} ${value.categoryName}`);
    return `<article class="course-context"><strong>2027 类别 ${code} ${course.categoryName}</strong>
      <p>专业基础课：${course.code} ${course.name}</p>
      <button type="button" data-book-code="${codeLike(code)}">查看教材</button>
      ${peers.length ? `<p>其他同课类别：${peers.join('；')}。同课不代表可以互报。</p>` : ''}</article>`;
  }).join('');
  box.innerHTML = entries.length > 3
    ? `<details><summary>查看 2027 年相关类别与基础课（${entries.length} 个类别）</summary>${content}</details>`
    : content;
}

function mappingMatchesToken(mapping, token) {
  if (isNumericToken(token)) {
    return normalize(mapping.category_code) === normalize(codeLike(token));
  }
  return [
    mapping.junior_school_name,
    mapping.junior_major_name,
    mapping.target_categories,
    courses[mapping.category_code]?.name,
  ].some((value) => includesValue(value, token));
}

function currentCourse(record) {
  const course = courses[record.category_code];
  return course && normalize(course.categoryName) === normalize(record.major_category) ? course : null;
}

function courseText(record) {
  const course = currentCourse(record);
  return course ? `2027 ${course.code} ${course.name}` : `2026 ${display(record.foundation_subject)}`;
}

function buildMappingContext(tokens) {
  const byToken = new Map();
  // 城市和本科院校可独立匹配，专科校名与专业须来自同一行。
  const schools = tokens.filter((token) => !isNumericToken(token) &&
    (DATA.junior_schools.includes(token) || (
      !DATA.cities.includes(token) && !DATA.schools.some((name) => includesValue(name, token)) &&
      DATA.junior_schools.some((name) => includesValue(name, token)))));
  const rows = schools.length ? DATA.mappings.filter((row) =>
    schools.every((token) => includesValue(row.junior_school_name, token))) : DATA.mappings;
  const majors = schools.length ? tokens.filter((token) => !schools.includes(token) && !isNumericToken(token) &&
    (DATA.junior_majors.includes(token) || (!DATA.majors.some((name) => includesValue(name, token)) &&
      DATA.junior_majors.some((name) => includesValue(name, token))))) : [];
  const scoped = majors.length ? rows.filter((row) => majors.every((token) => includesValue(row.junior_major_name, token))) : rows;
  tokens.forEach((token) => {
    const matches = scoped.filter((mapping) => mappingMatchesToken(mapping, token));
    byToken.set(token, {
      matches,
      categoryCodes: new Set(matches.map((mapping) => mapping.category_code).filter(Boolean)),
      requireMapping: majors.length > 0 && (schools.includes(token) || majors.includes(token)),
    });
  });
  return byToken;
}

function scoreToken(record, token, mappingInfo) {
  const normalizedToken = normalize(token);
  const code = codeLike(token);
  const reasons = [];
  let score = 0;
  const course = currentCourse(record);
  const mapped = course && mappingInfo?.categoryCodes.has(record.category_code);
  if (mappingInfo?.requireMapping && !mapped) return null;

  if (!isNumericToken(token)) {
    const checks = [
      ["院校", record.school_name, 80],
      ["本科专业", record.major_name, 75],
      ["城市", record.city, 24],
      ["办学性质", record.school_type, 20],
      ["2026类别", record.major_category, 68],
      ["2027基础课", course?.name, 46],
      ["备注", record.remark, 8],
    ];

    checks.forEach(([label, value, weight]) => {
      if (!value || !includesValue(value, token)) return;
      score += normalize(value) === normalizedToken ? weight + 20 : weight;
      reasons.push(`${label}命中`);
    });
  }

  if (record.category_code && normalize(record.category_code) === normalize(code)) {
    score += 82;
    reasons.push(`类别代码 ${record.category_code}`);
  }

  if (mapped) {
    score += 62;
    const sample = uniqueList(
      mappingInfo.matches
        .filter((mapping) => normalize(mapping.category_code) === normalize(record.category_code))
        .map((mapping) => mapping.junior_major_name),
    )
      .slice(0, 2)
      .join("、");
    reasons.push(sample ? `专科对照：${sample}` : "专科对照命中");
  }

  return score > 0 ? { score, reasons } : null;
}

function matchRecord(record, keyword, mappingContext) {
  const tokens = tokenize(keyword);
  if (!tokens.length) return { record, score: 0, reasons: ["默认展示"] };

  const reasons = [];
  let score = 0;
  for (const token of tokens) {
    const tokenScore = scoreToken(record, token, mappingContext.get(token));
    if (!tokenScore) return null;
    score += tokenScore.score;
    reasons.push(...tokenScore.reasons);
  }
  return { record, score, reasons: uniqueList(reasons) };
}

function searchRecords(keyword) {
  const tokens = tokenize(keyword);
  const mappingContext = buildMappingContext(tokens);
  return DATA.records
    .map((record) => matchRecord(record, keyword, mappingContext))
    .filter(Boolean);
}

function matchReasons(item, filters = {}) {
  const reasons = [...(item.reasons || [])];
  if (filters.city) reasons.push(`城市：${filters.city}`);
  if (filters.type) reasons.push(`性质：${filters.type}`);
  if (filters.year) reasons.push(`${filters.year} 分数`);
  return uniqueList(reasons).join(" / ") || "默认展示";
}

function setResultMeta(title, subtitle, count, unit = "条可报方向") {
  showCategories('', []);
  $("#resultTitle").textContent = title;
  $("#resultSubtitle").textContent = subtitle;
  $("#resultCount").textContent = `${count} ${unit}`;
  updateResultControls(false);
}

function emptyState(message) {
  $("#resultArea").innerHTML = `<div class="empty-state">${message}</div>`;
}

function updateResultControls(enabled) {
  const toolbar = $("#resultToolbar");
  const groupToggle = $("#resultGroupToggle");
  const sortWrap = $("#resultSortWrap");
  const sortSelect = $("#resultSortSelect");
  if (!toolbar || !groupToggle || !sortWrap || !sortSelect) return;

  toolbar.hidden = false;
  groupToggle.closest(".result-switch").hidden = !enabled;
  groupToggle.checked = resultState.groupBySchool;
  sortSelect.value = resultState.scoreSort;
  sortWrap.hidden = !enabled || resultState.groupBySchool;
}

function createResultExportButton() {
  const button = document.createElement("button");
  button.className = "result-export-button";
  button.id = "resultExportButton";
  button.type = "button";
  button.textContent = "下载结果表格";
  button.addEventListener("click", downloadResultFile);
  return button;
}

function appendResultExportControl(controls, visible) {
  if (!isMobileLayout()) return null;
  const button = createResultExportButton();
  const status = document.createElement("p");
  status.className = "result-download-status";
  status.id = "resultDownloadStatus";
  status.setAttribute("aria-live", "polite");
  button.hidden = !visible;
  status.hidden = !visible;
  controls.append(button, status);
  controls.classList.toggle("has-export", visible && Boolean($(".result-collapse-toggle", controls)));
  return { button, status };
}

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

function zipStored(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const directory = [];
  let offset = 0;
  const push = (value) => {
    parts.push(value);
    offset += value.length;
  };
  const uint16 = (value) => new Uint8Array([value & 255, (value >>> 8) & 255]);
  const uint32 = (value) => new Uint8Array([value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255]);

  files.forEach(([name, content]) => {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const checksum = crc32(data);
    const localOffset = offset;
    push(encoder.encode("PK\x03\x04"));
    push(uint16(20)); push(uint16(0x0800)); push(uint16(0)); push(uint16(0)); push(uint16(0));
    push(uint32(checksum)); push(uint32(data.length)); push(uint32(data.length)); push(uint16(nameBytes.length)); push(uint16(0)); push(nameBytes); push(data);
    directory.push({ nameBytes, checksum, size: data.length, localOffset });
  });

  const directoryOffset = offset;
  directory.forEach(({ nameBytes, checksum, size, localOffset }) => {
    push(encoder.encode("PK\x01\x02"));
    push(uint16(20)); push(uint16(20)); push(uint16(0x0800)); push(uint16(0)); push(uint16(0)); push(uint16(0));
    push(uint32(checksum)); push(uint32(size)); push(uint32(size)); push(uint16(nameBytes.length)); push(uint16(0)); push(uint16(0)); push(uint16(0)); push(uint16(0)); push(uint32(0)); push(uint32(localOffset)); push(nameBytes);
  });
  const directorySize = offset - directoryOffset;
  push(encoder.encode("PK\x05\x06"));
  push(uint16(0)); push(uint16(0)); push(uint16(directory.length)); push(uint16(directory.length)); push(uint32(directorySize)); push(uint32(directoryOffset)); push(uint16(0));
  return new Blob(parts, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function columnName(index) {
  let name = "";
  let current = index;
  while (current >= 0) {
    name = String.fromCharCode(65 + (current % 26)) + name;
    current = Math.floor(current / 26) - 1;
  }
  return name;
}

function resultExportItems() {
  return resultState.groupBySchool
    ? groupItems(resultState.items).flatMap((group) => group.items)
    : sortedFlatItems(resultState.items);
}

const exportHeaders = ["院校", "招生专业", "城市", "办学性质", "代码", "2026类别", "学制", "2026计划", "2026单列", "2026分数", "2025分数", "2024分数", "基础课（含年份）", "为什么匹配", "2026同校同专业其他代码"];

function resultExportRows() {
  return resultExportItems().map((item) => {
    const { record } = item;
    return [record.school_name, record.major_name, record.city, record.school_type, record.category_code, record.major_category, record.study_years ? `${record.study_years} 年` : "-", yearPlan(record, 2026), record.single_plan_2026, record.score_2026, record.score_2025, record.score_2024, courseText(record), matchReasons(item, resultState.filters), otherCodes(record)].map(display);
  });
}

function resultExportSummary() {
  const summary = summarizeItems(resultState.items);
  return [
    ["关键词", $("#schoolKeyword")?.value || "未填写"], ["城市", selectedText($("#schoolCity")) || "全部城市"], ["办学性质", selectedText($("#schoolType")) || "全部性质"], ["分数年份", $("#schoolYear")?.value || "2026"], ["分数区间", `${$("#scoreMin")?.value.trim() || "不限"} - ${$("#scoreMax")?.value.trim() || "不限"}`], ["展示方式", resultState.groupBySchool ? "按院校汇总" : "全部方向明细"], ["排序", resultState.groupBySchool ? "-" : selectedText($("#resultSortSelect"))], ["生成时间", new Date().toLocaleString("zh-CN", { hour12: false })], ["院校数", summary.schoolCount], ["招生专业数", summary.majorCount], ["方向数", summary.directionCount], ["2026计划", summary.planTotal || "-"], ["2026分数范围", summary.scoreText],
  ];
}

function xlsxSheet(rows, widths, strings, options = {}) {
  const { frozenRows = 1, mergeTitle = false } = options;
  const stringIndex = (value) => {
    const text = String(display(value));
    if (!strings.map.has(text)) strings.map.set(text, strings.values.push(text) - 1);
    return strings.map.get(text);
  };
  const cell = (value, row, column) => {
    const reference = `${columnName(column)}${row + 1}`;
    if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}" s="${row < frozenRows ? 1 : 0}"><v>${value}</v></c>`;
    return `<c r="${reference}" t="s" s="${row < frozenRows ? 1 : 2}"><v>${stringIndex(value)}</v></c>`;
  };
  const body = rows.map((values, row) => `<row r="${row + 1}"${mergeTitle && row === 0 ? ' ht="24" customHeight="1"' : ""}>${values.map((value, column) => cell(value, row, column)).join("")}</row>`).join("");
  const mergeCells = mergeTitle ? '<mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>' : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${frozenRows}" topLeftCell="A${frozenRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${body}</sheetData>${mergeCells}</worksheet>`;
}

function createXlsxBlob() {
  if (typeof Blob !== "function" || typeof URL?.createObjectURL !== "function") throw new Error("当前浏览器不支持 XLSX 下载");
  const strings = { map: new Map(), values: [] };
  const summaryRows = [["筛选条件与结果概览"], ["筛选项", "当前值"], ...resultExportSummary()];
  const detailRows = [exportHeaders, ...resultExportRows()];
  const sheet1 = xlsxSheet(summaryRows, [24, 38], strings, { frozenRows: 2, mergeTitle: true });
  const sheet2 = xlsxSheet(detailRows, [22, 22, 12, 12, 10, 20, 10, 12, 12, 12, 12, 12, 24, 36, 28], strings);
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.values.length}" uniqueCount="${strings.values.length}">${strings.values.map((value) => `<si><t xml:space="preserve">${xmlEscape(value)}</t></si>`).join("")}</sst>`;
  return zipStored([
    ["[Content_Types].xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/worksheets/sheet2.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/><Override PartName=\"/xl/sharedStrings.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml\"/></Types>"],
    ["_rels/.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>"],
    ["xl/workbook.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheets><sheet name=\"筛选条件与结果概览\" sheetId=\"1\" r:id=\"rId1\"/><sheet name=\"结果明细\" sheetId=\"2\" r:id=\"rId2\"/></sheets></workbook>"],
    ["xl/_rels/workbook.xml.rels", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet2.xml\"/><Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/><Relationship Id=\"rId4\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings\" Target=\"sharedStrings.xml\"/></Relationships>"],
    ["xl/styles.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><fonts count=\"2\"><font><sz val=\"11\"/><name val=\"Microsoft YaHei\"/></font><font><b/><sz val=\"11\"/><color rgb=\"FF000000\"/><name val=\"Microsoft YaHei\"/></font></fonts><fills count=\"1\"><fill><patternFill patternType=\"none\"/></fill></fills><borders count=\"1\"><border><left/><right/><top/><bottom/></border></borders><cellStyleXfs count=\"1\"><xf/></cellStyleXfs><cellXfs count=\"3\"><xf xfId=\"0\"/><xf xfId=\"0\" fontId=\"1\" applyFont=\"1\"><alignment horizontal=\"center\" vertical=\"center\" wrapText=\"1\"/></xf><xf xfId=\"0\"><alignment vertical=\"top\" wrapText=\"1\"/></xf></cellXfs></styleSheet>"],
    ["xl/sharedStrings.xml", shared], ["xl/worksheets/sheet1.xml", sheet1], ["xl/worksheets/sheet2.xml", sheet2],
  ]);
}

function csvCell(value) {
  const text = String(display(value));
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function createCsvBlob() {
  const rows = [["筛选条件与结果概览"], ...resultExportSummary(), [], exportHeaders, ...resultExportRows()];
  return new Blob(["\ufeff", rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
}

function triggerResultDownload(blob, filename) {
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function downloadResultFile() {
  const status = $("#resultDownloadStatus");
  const date = new Date().toISOString().slice(0, 10);
  try {
    triggerResultDownload(createXlsxBlob(), `专升本查询结果-${date}.xlsx`);
    if (status) status.textContent = "已生成 XLSX 结果表格。";
  } catch (error) {
    triggerResultDownload(createCsvBlob(), `专升本查询结果-${date}.csv`);
    if (status) status.textContent = "当前浏览器无法生成 XLSX，已下载 CSV 结果表格。";
  }
}

function selectedText(select) {
  return select?.selectedOptions?.[0]?.textContent || "";
}

function updateMobileFilterSummary() {
  const summary = $("#schoolFilterSummary");
  if (!summary) return;
  const city = selectedText($("#schoolCity")) || "全部城市";
  const type = selectedText($("#schoolType")) || "全部性质";
  const year = $("#schoolYear")?.value || "2026";
  const min = $("#scoreMin")?.value.trim();
  const max = $("#scoreMax")?.value.trim();
  const scoreRange = min || max ? `${min || "最低"}-${max || "最高"}` : "分数区间";
  summary.textContent = `${city} / ${type} / ${year} / ${scoreRange}`;
}

function initMobileFilters() {
  const toggle = $("#schoolFilterToggle");
  const fields = $("#schoolAdvancedFilters");
  if (!toggle || !fields) return;

  toggle.addEventListener("click", () => {
    const open = !fields.classList.contains("is-open");
    fields.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
  });

  ["schoolCity", "schoolType", "schoolYear", "scoreMin", "scoreMax"].forEach((id) => {
    const field = $(`#${id}`);
    if (!field) return;
    field.addEventListener("change", updateMobileFilterSummary);
    field.addEventListener("input", updateMobileFilterSummary);
  });

  updateMobileFilterSummary();
}

function initMobileSortPanel() {
  const select = $("#resultSortSelect");
  if (!select) return;

  const trigger = document.createElement("button");
  trigger.className = "mobile-sort-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.textContent = selectedText(select);
  select.insertAdjacentElement("afterend", trigger);

  const sheet = document.createElement("div");
  sheet.className = "mobile-sort-sheet";
  sheet.setAttribute("role", "listbox");
  sheet.setAttribute("aria-label", "选择排序方式");
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="mobile-sort-card">
      <div class="mobile-sort-head">
        <strong>排序方式</strong>
        <button type="button" data-sort-close>关闭</button>
      </div>
      <div class="mobile-sort-options"></div>
    </div>
  `;
  select.closest(".result-sort").insertAdjacentElement("afterend", sheet);

  const optionWrap = sheet.querySelector(".mobile-sort-options");
  Array.from(select.options).forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.value = option.value;
    button.textContent = option.textContent;
    optionWrap.append(button);
  });

  function sync() {
    trigger.textContent = selectedText(select);
    optionWrap.querySelectorAll("button").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.value === select.value);
    });
  }

  function open() {
    if (!isMobileLayout()) return;
    sync();
    sheet.hidden = false;
  }

  function close() {
    sheet.hidden = true;
    trigger.focus({ preventScroll: true });
  }

  trigger.addEventListener("click", open);
  select.addEventListener("change", sync);
  sheet.addEventListener("click", (event) => {
    if (event.target === sheet || event.target.matches("[data-sort-close]")) {
      close();
      return;
    }
    const button = event.target.closest("[data-value]");
    if (!button) return;
    select.value = button.dataset.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !sheet.hidden) close();
  });
  document.addEventListener("click", (event) => {
    if (sheet.hidden || trigger.contains(event.target) || sheet.contains(event.target)) return;
    close();
  });

  sync();
}

function uniquePrograms(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = item.record.program_key;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uniqueMappings(mappings) {
  const seen = new Set();
  return mappings.filter((mapping) => {
    const key = `${mapping.junior_school_code}|${mapping.junior_major_name}|${mapping.category_code}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function groupItems(items) {
  const groups = new Map();
  items.forEach((item) => {
    const key = item.record.school_name;
    if (!groups.has(key)) {
      groups.set(key, {
        school: item.record.school_name,
        city: item.record.city,
        type: item.record.school_type,
        items: [],
      });
    }
    groups.get(key).items.push(item);
  });
  return [...groups.values()];
}

function summarizeGroup(group) {
  const programPlans = new Map();
  const scores = [];
  group.items.forEach(({ record }) => {
    if (!programPlans.has(record.program_key)) {
      programPlans.set(record.program_key, toNumber(record.plan_2026) || 0);
    }
    const score = scoreValue(record, 2026);
    if (score !== null) scores.push(score);
  });
  const planTotal = [...programPlans.values()].reduce((sum, value) => sum + value, 0);
  const uniqueMajors = new Set(group.items.map(({ record }) => record.major_name)).size;
  const scoreText = scores.length ? `${Math.min(...scores).toFixed(2)} - ${Math.max(...scores).toFixed(2)}` : "-";
  return { planTotal, uniqueMajors, scoreText };
}

function summarizeItems(items) {
  const programPlans = new Map();
  const scores = [];
  items.forEach(({ record }) => {
    if (!programPlans.has(record.program_key)) {
      programPlans.set(record.program_key, toNumber(record.plan_2026) || 0);
    }
    const score = scoreValue(record, 2026);
    if (score !== null) scores.push(score);
  });
  const planTotal = [...programPlans.values()].reduce((sum, value) => sum + value, 0);
  return {
    schoolCount: new Set(items.map(({ record }) => record.school_name)).size,
    majorCount: new Set(items.map(({ record }) => record.major_name)).size,
    directionCount: items.length,
    planTotal,
    scoreText: scores.length ? `${Math.min(...scores).toFixed(2)} - ${Math.max(...scores).toFixed(2)}` : "-",
  };
}

function resultOverview(items) {
  const summary = summarizeItems(items);
  return `
    <div class="result-overview">
      <article><span>院校</span><strong>${summary.schoolCount}</strong></article>
      <article><span>招生专业</span><strong>${summary.majorCount}</strong></article>
      <article><span>可报方向</span><strong>${summary.directionCount}</strong></article>
      <article><span>2026计划</span><strong>${summary.planTotal || "-"}</strong></article>
      <article><span>2026分数</span><strong>${summary.scoreText}</strong></article>
    </div>
  `;
}

function scoreSortConfig(value) {
  const [prefix, year, direction] = String(value || "score_2026_desc").split("_");
  return {
    field: `${prefix}_${year}`,
    direction: direction === "asc" ? "asc" : "desc",
  };
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""), "zh-CN");
}

function sortedFlatItems(items) {
  const { field, direction } = scoreSortConfig(resultState.scoreSort);
  return [...items].sort((a, b) => {
    const scoreA = toNumber(a.record[field]);
    const scoreB = toNumber(b.record[field]);
    const aMissing = scoreA === null;
    const bMissing = scoreB === null;
    if (aMissing && !bMissing) return 1;
    if (!aMissing && bMissing) return -1;
    if (!aMissing && !bMissing && scoreA !== scoreB) {
      return direction === "asc" ? scoreA - scoreB : scoreB - scoreA;
    }
    return (
      compareText(a.record.school_name, b.record.school_name) ||
      compareText(a.record.major_name, b.record.major_name) ||
      compareText(a.record.category_code, b.record.category_code)
    );
  });
}

function createFlatResults(items, filters = {}, options = {}) {
  if (!items.length) {
    emptyState("没有找到匹配结果。可以减少筛选条件，或换一个院校、专业、专科专业、类别代码再试。");
    return;
  }

  const sorted = sortedFlatItems(items);
  const visible = isMobileLayout() ? sorted : sorted.slice(0, CONFIG.maxRows);
  const rows = visible
    .map(({ record, reasons }) => {
      return `
        <tr>
          <td class="col-school" data-label="院校">
            <strong>${display(record.school_name)}</strong>
            <span class="row-sub">${display(record.city)} / ${display(record.school_type)}</span>
          </td>
          <td class="col-major" data-label="招生专业">
            <strong>${display(record.major_name)}</strong>${crossCodes(record)}
            <span class="row-sub">学制 ${display(record.study_years)} 年</span>
          </td>
          <td class="col-code" data-label="代码"><span class="code-pill">${display(record.category_code)}</span></td>
          <td class="col-category" data-label="2026类别">${display(record.major_category)}</td>
          <td class="col-plan num" data-label="2026计划">${display(yearPlan(record, 2026))}</td>
          <td class="col-single-plan num" data-label="2026单列">${display(record.single_plan_2026)}</td>
          <td class="col-score num score-2026" data-label="2026分数">${display(record.score_2026)}</td>
          <td class="col-score num" data-label="2025分数">${display(record.score_2025)}</td>
          <td class="col-score num" data-label="2024分数">${display(record.score_2024)}</td>
          <td class="col-course" data-label="基础课">${courseText(record)}</td>
          <td class="col-reason" data-label="为什么匹配">${matchReasons({ record, reasons }, filters)}</td>
        </tr>
      `;
    })
    .join("");

  $("#resultArea").innerHTML = `
    ${resultOverview(items)}
    ${options.prependHtml || ""}
    <article class="school-result-card flat-result-card">
      <header class="school-result-head">
        <div class="school-result-identity">
          <h3>全部方向明细</h3>
          <p>关闭院校汇总后，按所选分数列跨院校排序展示。</p>
        </div>
      </header>
      <div class="table-scroll compact-table flat-table" aria-label="全部可报方向明细">
        <table>
          <colgroup>
            <col class="col-school" />
            <col class="col-major" />
            <col class="col-code" />
            <col class="col-category" />
            <col class="col-plan" />
            <col class="col-single-plan" />
            <col class="col-score" />
            <col class="col-score" />
            <col class="col-score" />
            <col class="col-course" />
            <col class="col-reason" />
          </colgroup>
          <thead>
            <tr>
              <th class="col-school">院校名称</th>
              <th class="col-major">招生专业</th>
              <th class="col-code">代码</th>
              <th class="col-category">2026类别</th>
              <th class="col-plan num">2026计划</th>
              <th class="col-single-plan num">2026单列</th>
              <th class="col-score num">2026分数</th>
              <th class="col-score num">2025分数</th>
              <th class="col-score num">2024分数</th>
              <th class="col-course">基础课</th>
              <th class="col-reason">为什么匹配</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </article>
    ${
      items.length > CONFIG.maxRows
        ? `<p class="empty-state">当前展示的是部分结果；可展开查看更多或收起结果，也可按城市、院校或分数区间缩小范围。</p>`
        : ""
    }
  `;
}

function setupResultCollapse() {
  const resultArea = $("#resultArea");
  if (!resultArea) return;

  const visibleLimit = 1;
  const grouped = resultState.groupBySchool;
  const groupedCards = grouped ? $$(".result-groups > .school-result-card", resultArea) : [];
  const collapseUnits = grouped ? groupedCards : $$(".flat-result-card tbody > tr", resultArea);
  const resultList = grouped ? $(".result-groups", resultArea) : $(".flat-result-card", resultArea);
  if (!resultList) return;

  const controls = document.createElement("div");
  controls.className = "result-collapse-controls";
  if (collapseUnits.length <= visibleLimit) {
    appendResultExportControl(controls, true);
    if (controls.childElementCount) resultList.insertAdjacentElement("afterend", controls);
    return;
  }
  const toggle = document.createElement("button");
  toggle.className = "result-collapse-toggle";
  toggle.type = "button";
  resultList.id = "resultUnits";
  toggle.setAttribute("aria-controls", resultList.id);
  controls.append(toggle);
  const exportControls = appendResultExportControl(controls, resultState.expanded);

  function sync(animate = false) {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      resultList.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
    }
    const startHeight = animate && !reduceMotion ? resultList.getBoundingClientRect().height : 0;
    if (grouped) {
      collapseUnits.forEach((card, cardIndex) => {
        const hidden = !resultState.expanded && cardIndex >= visibleLimit;
        card.hidden = hidden;
        card.classList.toggle("result-collapse-unit", hidden);
      });
    } else {
      collapseUnits.forEach((unit, unitIndex) => {
        const hidden = !resultState.expanded && unitIndex >= visibleLimit;
        unit.hidden = hidden;
        unit.classList.toggle("result-collapse-unit", hidden);
      });
    }
    toggle.textContent = resultState.expanded ? "收起更多" : "展开更多";
    toggle.setAttribute("aria-expanded", String(resultState.expanded));
    if (exportControls) {
      exportControls.button.hidden = !resultState.expanded;
      exportControls.status.hidden = !resultState.expanded;
      controls.classList.toggle("has-export", resultState.expanded);
    }

    if (animate && !reduceMotion && typeof resultList.animate === "function") {
      const endHeight = resultList.getBoundingClientRect().height;
      resultList.getAnimations().forEach((animation) => animation.cancel());
      resultList.style.overflow = "hidden";
      const animation = resultList.animate(
        [
          { height: `${startHeight}px`, opacity: 0.86, transform: "translateY(-4px)" },
          { height: `${endHeight}px`, opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      animation.addEventListener("finish", () => resultList.style.removeProperty("overflow"), { once: true });
    }
  }

  toggle.addEventListener("click", () => {
    resultState.expanded = !resultState.expanded;
    sync(true);
    if (!resultState.expanded) {
      const section = resultArea.closest(".results-section");
      const title = $("#resultTitle");
      section?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      if (title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    }
  });

  resultList.insertAdjacentElement("afterend", controls);
  sync();
}

function renderDirectionResults(items, filters = {}, options = {}) {
  resultState.items = items;
  resultState.filters = filters;
  resultState.prependHtml = options.prependHtml || "";
  resultState.expanded = false;
  updateResultControls(true);
  if (resultState.groupBySchool) {
    createGroupedResults(items, filters, options);
  } else {
    createFlatResults(items, filters, options);
  }
  setupResultCollapse();
}

function rerenderDirectionResults() {
  renderDirectionResults(resultState.items, resultState.filters, { prependHtml: resultState.prependHtml });
}

function createGroupedResults(items, filters = {}, options = {}) {
  if (!items.length) {
    emptyState("没有找到匹配结果。可以减少筛选条件，或换一个院校、专业、专科专业、类别代码再试。");
    return;
  }

  const visible = isMobileLayout() ? items : items.slice(0, CONFIG.maxRows);
  const groups = groupItems(visible);
  const html = groups
    .map((group) => {
      const summary = summarizeGroup(group);
      const rows = group.items
        .map(({ record, reasons }) => {
          return `
            <tr>
              <td class="col-major" data-label="招生专业">
                <strong>${display(record.major_name)}</strong>${crossCodes(record)}
                <span class="row-sub">学制 ${display(record.study_years)} 年</span>
              </td>
              <td class="col-code" data-label="代码"><span class="code-pill">${display(record.category_code)}</span></td>
              <td class="col-category" data-label="2026类别">${display(record.major_category)}</td>
              <td class="col-plan num" data-label="2026计划">${display(yearPlan(record, 2026))}</td>
              <td class="col-single-plan num" data-label="2026单列">${display(record.single_plan_2026)}</td>
              <td class="col-score num score-2026" data-label="2026分数">${display(record.score_2026)}</td>
              <td class="col-score num" data-label="2025分数">${display(record.score_2025)}</td>
              <td class="col-score num" data-label="2024分数">${display(record.score_2024)}</td>
              <td class="col-course" data-label="基础课">${courseText(record)}</td>
              <td class="col-reason" data-label="为什么匹配">${matchReasons({ record, reasons }, filters)}</td>
            </tr>
          `;
        })
        .join("");

      return `
        <article class="school-result-card">
          <header class="school-result-head">
            <div class="school-result-identity">
              <h3>${display(group.school)}</h3>
              <p>${display(group.city)} / ${display(group.type)}</p>
            </div>
            <div class="school-result-stats">
              <span>${summary.uniqueMajors} 个招生专业</span>
              <span>${group.items.length} 条可报方向</span>
              <span>2026 计划 ${summary.planTotal || "-"}</span>
              <span>分数 ${summary.scoreText}</span>
            </div>
          </header>
          <div class="table-scroll compact-table" aria-label="${group.school} 可报方向">
            <table>
              <colgroup>
                <col class="col-major" />
                <col class="col-code" />
                <col class="col-category" />
                <col class="col-plan" />
                <col class="col-single-plan" />
                <col class="col-score" />
                <col class="col-score" />
                <col class="col-score" />
                <col class="col-course" />
                <col class="col-reason" />
              </colgroup>
              <thead>
                <tr>
                  <th class="col-major">招生专业</th>
                  <th class="col-code">代码</th>
                  <th class="col-category">2026类别</th>
                  <th class="col-plan num">2026计划</th>
                  <th class="col-single-plan num">2026单列</th>
                  <th class="col-score num">2026分数</th>
                  <th class="col-score num">2025分数</th>
                  <th class="col-score num">2024分数</th>
                  <th class="col-course">基础课</th>
                  <th class="col-reason">为什么匹配</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </article>
      `;
    })
    .join("");

  $("#resultArea").innerHTML = `
    ${resultOverview(items)}
    ${options.prependHtml || ""}
    <div class="result-groups">${html}</div>
    ${
      items.length > CONFIG.maxRows
        ? `<p class="empty-state">当前展示的是部分结果；可展开查看更多或收起结果，也可按城市、院校或分数区间缩小范围。</p>`
        : ""
    }
  `;
}

function runSchoolSearch() {
  const keyword = $("#schoolKeyword").value;
  const city = $("#schoolCity").value;
  const type = $("#schoolType").value;
  const year = Number($("#schoolYear").value || 2026);
  const min = toNumber($("#scoreMin").value);
  const max = toNumber($("#scoreMax").value);

  const items = searchRecords(keyword)
    .filter(({ record }) => !city || record.city === city)
    .filter(({ record }) => !type || record.school_type === type)
    .filter(({ record }) => {
      const score = effectiveScore(record, year);
      if (min !== null && (score === null || score < min)) return false;
      if (max !== null && (score === null || score > max)) return false;
      return true;
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const scoreA = scoreValue(a.record, year) ?? -1;
      const scoreB = scoreValue(b.record, year) ?? -1;
      return scoreB - scoreA;
    });

  setResultMeta(
    "院校与专业结果",
    `2026 本科招生仅作历史参考，同号类别可能异名。按匹配度和 ${year} 分数筛选，可切换院校汇总或全部方向排序。`,
    items.length,
  );
  showCategories(keyword, items);
  renderDirectionResults(items, { keyword, city, type, year, min, max });
}

function tierForDiff(diff) {
  if (diff >= 10) return { tier: "保", probability: diff >= 20 ? "95%" : "85%" };
  if (diff >= -5) return { tier: "稳", probability: diff >= 0 ? "70%" : "55%" };
  if (diff >= -25) return { tier: "冲", probability: diff >= -15 ? "35%" : "20%" };
  return { tier: "冲", probability: "10%" };
}

function runRecommend() {
  const score = toNumber($("#myScore").value);
  const major = $("#recommendMajor").value;
  const city = $("#recommendCity").value;
  const type = $("#recommendType").value;

  if (score === null || !normalize(major)) {
    setResultMeta("冲稳保结果", "请输入总分和目标本科专业。", 0);
    emptyState("请输入你的总分和目标本科专业，再生成冲稳保推荐。");
    return;
  }

  const grouped = { 冲: [], 稳: [], 保: [] };
  const matched = uniquePrograms(
    searchRecords(major)
      .filter(({ record }) => includesValue(record.major_name, major))
      .filter(({ record }) => !city || record.city === city)
      .filter(({ record }) => !type || record.school_type === type),
  );

  matched.forEach(({ record }) => {
    const base = bestScore(record);
    if (!base) return;
    const diff = Number((score - base.score).toFixed(3));
    const result = tierForDiff(diff);
    grouped[result.tier].push({ record, diff, probability: result.probability, base });
  });

  Object.values(grouped).forEach((items) => items.sort((a, b) => b.diff - a.diff));
  const total = grouped.冲.length + grouped.稳.length + grouped.保.length;
  setResultMeta("冲稳保结果", "按去重后的院校专业计算，优先使用 2026 分数，缺失时回退 2025 / 2024。", total, "个招生专业");

  if (!total) {
    emptyState("没有找到可计算的推荐结果。可以换一个专业名称，或减少城市 / 办学性质筛选。");
    return;
  }

  const html = ["保", "稳", "冲"].map((tier) => {
    const items = grouped[tier].slice(0, 8);
    const body = items.length
      ? items
          .map(
            (item) => `
            <div class="mini-result">
              <strong>${item.record.school_name} · ${item.record.major_name}</strong>
              <span>${item.record.city} / ${item.record.school_type} / 使用 ${item.base.year} 分数 ${item.base.score}</span>
              <span>分差 ${item.diff >= 0 ? "+" : ""}${item.diff}，参考概率 ${item.probability}</span>
            </div>
          `,
          )
          .join("")
      : `<div class="mini-result"><span>暂无 ${tier} 类结果</span></div>`;
    return `
      <section class="tier-card">
        <h3>${tier} · ${grouped[tier].length} 个</h3>
        <div class="tier-body result-list">${body}</div>
      </section>
    `;
  });

  $("#resultArea").innerHTML = `<div class="tier-grid">${html.join("")}</div>`;
}

function runTarget() {
  const major = $("#targetMajor").value;
  if (!normalize(major)) {
    setResultMeta("目标专业分数", "请输入目标本科专业。", 0);
    emptyState("请输入本科专业名称，例如：护理学、财务管理、计算机科学与技术。");
    return;
  }

  const matched = uniquePrograms(searchRecords(major).filter(({ record }) => includesValue(record.major_name, major)));
  const allScores = matched.map(({ record }) => ({ record, best: bestScore(record) })).filter((item) => item.best);
  const publicScores = allScores.filter((item) => item.record.school_type === "公办");

  setResultMeta("目标专业分数", `匹配 ${matched.length} 个招生专业，只使用有效分数计算。`, matched.length, "个招生专业");

  if (!allScores.length) {
    emptyState("该专业在 2024-2026 年没有可计算的有效分数，暂不生成目标分。");
    return;
  }

  const minAll = allScores.reduce((best, item) => (item.best.score < best.best.score ? item : best), allScores[0]);
  const minPublic = publicScores.length
    ? publicScores.reduce((best, item) => (item.best.score < best.best.score ? item : best), publicScores[0])
    : null;

  const cards = [
    {
      title: "保底目标分",
      value: Math.ceil(minAll.best.score + 10),
      desc: `${minAll.record.school_name} / ${minAll.record.major_name}，参考 ${minAll.best.year} 最低分 ${minAll.best.score}`,
    },
    {
      title: "冲刺公办目标分",
      value: minPublic ? Math.ceil(minPublic.best.score + 10) : "-",
      desc: minPublic
        ? `${minPublic.record.school_name} / ${minPublic.record.major_name}，参考 ${minPublic.best.year} 最低分 ${minPublic.best.score}`
        : "当前匹配结果中暂无公办院校有效分数",
    },
    {
      title: "匹配院校数",
      value: new Set(matched.map(({ record }) => record.school_name)).size,
      desc: "建议结合城市、办学性质和招生计划综合判断。",
    },
  ];

  $("#resultArea").innerHTML = `
    <div class="target-cards">
      ${cards
        .map(
          (card) => `
        <article class="target-card">
          <h3>${card.title}</h3>
          <div class="target-body">
            <span class="target-number">${card.value}</span>
            <p>${card.desc}</p>
          </div>
        </article>
      `,
        )
        .join("")}
    </div>
  `;
}

function runMapping() {
  const keyword = $("#mappingMajor").value;
  const tokens = tokenize(keyword);

  if (!tokens.length) {
    setResultMeta("专本对照结果", "请输入专业或类别代码。", 0);
    emptyState("请输入专业或类别代码。");
    return;
  }

  const mappingContext = buildMappingContext(tokens);
  const mappingMatches = uniqueMappings(
    mappingContext.get(tokens[0]).matches.filter((row) => tokens.every((token) => mappingMatchesToken(row, token))),
  );
  const categoryCodes = new Set(mappingMatches.map((mapping) => mapping.category_code).filter(Boolean));
  const items = DATA.records
    .map((record) => {
      const direct = matchRecord(record, keyword, mappingContext);
      return direct;
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const scoreA = scoreValue(a.record, 2026) ?? scoreValue(a.record, 2025) ?? scoreValue(a.record, 2024) ?? -1;
      const scoreB = scoreValue(b.record, 2026) ?? scoreValue(b.record, 2025) ?? scoreValue(b.record, 2024) ?? -1;
      return scoreB - scoreA;
    });


  const juniorMajorCount = new Set(mappingMatches.map((mapping) => mapping.junior_major_name)).size;
  const juniorSchoolCount = new Set(mappingMatches.map((mapping) => mapping.junior_school_name)).size;
  const categoryText = uniqueList(mappingMatches.map((mapping) => `${mapping.category_code} ${mapping.target_categories}`))
    .slice(0, 6)
    .join(" / ");

  const prependHtml = `
    <div class="mapping-summary">
      <article><span>匹配专科专业</span><strong>${juniorMajorCount || "-"}</strong></article>
      <article><span>涉及专科院校</span><strong>${juniorSchoolCount || "-"}</strong></article>
      <article><span>2027对接类别</span><strong>${categoryCodes.size || "-"}</strong></article>
      <p>${categoryText || "按本科专业、类别或基础课直接匹配。"}</p>
    </div>
  `;

  setResultMeta("专本对照结果", "2027 专科对照；2026 本科招生仅作历史参考，同号类别可能异名。", items.length);
  showCategories(keyword, items, mappingMatches);
  if (!items.length) {
    emptyState('未找到匹配的本科历史方向。');
    if (mappingMatches.length) $('#resultArea').insertAdjacentHTML('afterbegin', prependHtml);
    return;
  }
  renderDirectionResults(items, { keyword, year: 2026 }, { prependHtml });
}

function createSuggest(input, values, onSelect, current = new Set()) {
  if (!input) return;
  input.parentElement.classList.add("suggest-anchor");
  const box = document.createElement("div");
  box.className = "suggestions";
  input.parentElement.append(box);

  function close() {
    box.classList.remove("is-open");
    box.innerHTML = "";
  }

  function open() {
    const key = normalize(input.value);
    if (!key) {
      close();
      return;
    }

    const matches = values.filter((value) => normalize(value).includes(key)).slice(0, 30);
    if (!matches.length) {
      close();
      return;
    }

    box.innerHTML = matches.map((value) => {
      const label = current.has(value) ? '2027 对照' : '2026 历史';
      return `<button class="suggestion-item" type="button"><span>${value}</span> <small>${label}</small></button>`;
    }).join('');
    box.classList.add("is-open");
  }

  box.addEventListener("mousedown", (event) => {
    const item = event.target.closest(".suggestion-item");
    if (!item) return;
    event.preventDefault();
    input.value = item.querySelector('span').textContent;
    close();
    if (onSelect) onSelect();
  });

  input.addEventListener("input", open);
  input.addEventListener("focus", open);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  document.addEventListener("click", (event) => {
    if (!input.parentElement.contains(event.target)) close();
  });
}

function initSuggests() {
  const currentValues = Object.entries(courses).flatMap(([code, course]) => [code, course.categoryName, course.name]);
  const current = new Set([...currentValues, ...DATA.junior_majors, ...DATA.junior_schools]);
  const schoolSearchItems = uniqueList([
    ...currentValues,
    ...DATA.schools,
    ...DATA.majors,
    ...DATA.cities,
    ...DATA.category_codes,

    ...DATA.junior_majors,
    ...DATA.junior_schools,
    ...DATA.records.map((record) => record.major_category),
  ]);
  const majorItems = uniqueList(DATA.majors);
  const mappingItems = uniqueList([
    ...currentValues,
    ...DATA.junior_majors,
    ...DATA.junior_schools,
    ...DATA.majors,
    ...DATA.category_codes,
    ...DATA.records.flatMap((record) => splitCategory(record.major_category)),

  ]);

  createSuggest($("#schoolKeyword"), schoolSearchItems, runSchoolSearch, current);
  createSuggest($("#recommendMajor"), majorItems, null);
  createSuggest($("#targetMajor"), majorItems, null);
  createSuggest($("#mappingMajor"), mappingItems, runMapping, current);
}

function initTabs() {
  $('#categoryContext').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-book-code]');
    if (button) window.openCourseBooks?.(button.dataset.bookCode, button);
  });
  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((item) => item.classList.remove("is-active"));
      $$(".panel").forEach((item) => item.classList.remove("is-active"));
      tab.classList.add("is-active");
      $('.results-section').hidden = ['ranks', 'books'].includes(tab.dataset.tab);
      $(`[data-panel="${tab.dataset.tab}"]`).classList.add("is-active");
    });
  });
}

function initSlider() {
  const slider = $("[data-slider]");
  const slides = $$(".slide");
  const dots = $(".dots");
  const motionClasses = ["is-entering-next", "is-entering-prev", "is-leaving-next", "is-leaving-prev"];
  let index = 0;
  let timer = null;
  let transitionSequence = 0;
  let isHovered = false;
  let isFocusPaused = false;

  slides.forEach((slide, slideIndex) => {
    slide.setAttribute("aria-hidden", slideIndex === 0 ? "false" : "true");
    const dot = document.createElement("button");
    dot.className = `dot${slideIndex === 0 ? " is-active" : ""}`;
    dot.type = "button";
    dot.setAttribute("aria-label", `查看第 ${slideIndex + 1} 张高分学员展示`);
    dot.addEventListener("click", () => navigate(slideIndex, slideIndex < index ? "prev" : "next"));
    dots.append(dot);
  });

  function syncState() {
    slides.forEach((slide, slideIndex) => {
      const active = slideIndex === index;
      slide.setAttribute("aria-hidden", active ? "false" : "true");
    });
    $$(".dot").forEach((dot, dotIndex) => {
      const active = dotIndex === index;
      dot.classList.toggle("is-active", active);
      dot.setAttribute("aria-current", active ? "true" : "false");
    });
  }

  function clearMotion(slide) {
    slide.classList.remove(...motionClasses);
  }

  function show(nextIndex, direction = "next", animate = true) {
    const normalizedIndex = (nextIndex + slides.length) % slides.length;
    if (normalizedIndex === index) {
      syncState();
      return;
    }

    const currentSlide = slides[index];
    const nextSlide = slides[normalizedIndex];
    const enteringClass = direction === "prev" ? "is-entering-prev" : "is-entering-next";
    const leavingClass = direction === "prev" ? "is-leaving-prev" : "is-leaving-next";
    const sequence = ++transitionSequence;

    slides.forEach(clearMotion);
    if (animate) {
      nextSlide.classList.add(enteringClass);
      nextSlide.getBoundingClientRect();
      currentSlide.classList.add(leavingClass);
    }
    currentSlide.classList.remove("is-active");
    nextSlide.classList.remove(enteringClass);
    nextSlide.classList.add("is-active");
    index = normalizedIndex;
    syncState();

    if (animate) {
      window.setTimeout(() => {
        if (sequence === transitionSequence) currentSlide.classList.remove(leavingClass);
      }, 560);
    }
  }

  function start() {
    stop();
    if (isHovered || isFocusPaused) return;
    timer = window.setInterval(() => show(index + 1, "next"), 3000);
  }

  function stop() {
    window.clearInterval(timer);
  }

  function navigate(nextIndex, direction) {
    show(nextIndex, direction);
    isFocusPaused = false;
    start();
  }

  $(".slide-btn.prev").addEventListener("click", () => navigate(index - 1, "prev"));
  $(".slide-btn.next").addEventListener("click", () => navigate(index + 1, "next"));
  slider.addEventListener("mouseenter", () => {
    isHovered = true;
    stop();
  });
  slider.addEventListener("mouseleave", () => {
    isHovered = false;
    start();
  });
  slider.addEventListener("focusin", () => {
    isFocusPaused = true;
    stop();
  });
  slider.addEventListener("focusout", (event) => {
    if (event.relatedTarget && slider.contains(event.relatedTarget)) return;
    isFocusPaused = false;
    start();
  });
  show(0, "next", false);
  start();
}

function mapSearchUrl(campus) {
  return `https://uri.amap.com/marker?position=${campus.lng},${campus.lat}&name=${encodeURIComponent(campus.name)}&coordinate=gaode&callnative=0`;
}

function mapNavigationUrl(campus) {
  return `https://uri.amap.com/navigation?to=${campus.lng},${campus.lat},${encodeURIComponent(campus.name)}&mode=car&coordinate=gaode&callnative=0`;
}

function initCampus() {
  $("#campusGrid").innerHTML = campuses
    .map((campus) => {
      return `
        <article class="campus-card">
          <a class="map-preview" target="_blank" rel="noreferrer" href="${mapSearchUrl(campus)}" aria-label="在高德地图查看${campus.name}">
            <span class="map-route route-a"></span>
            <span class="map-route route-b"></span>
            <span class="map-pin"></span>
            <span class="map-badge">GCJ02 高德坐标</span>
            <span class="map-label">精准定位</span>
            <span class="map-coord">${campus.lng.toFixed(6)}, ${campus.lat.toFixed(6)}</span>
          </a>
          <h3>${campus.name}</h3>
          <p>${campus.address}</p>
          <div class="campus-actions">
            <a class="map-link" target="_blank" rel="noreferrer" href="${mapSearchUrl(campus)}">打开地图</a>
            <a class="nav-link" target="_blank" rel="noreferrer" href="${mapNavigationUrl(campus)}">路线导航</a>
          </div>
        </article>
      `;
    })
    .join("");
}

function initCampusGallery() {
  const dialog = $("#campusGalleryDialog");
  const image = $("#campusGalleryImage");
  const count = $("#campusGalleryCount");
  const caption = $("#campusGalleryCaption");
  if (!dialog || !image || !count || !caption) return;

  const photos = [
    ["training-library", "集训营图书馆"],
    ["training-dorm", "集训营宿舍"],
    ["training-gym", "集训营健身房"],
    ["training-sports", "集训营运动空间"],
    ["training-cafeteria", "集训营餐厅"],
    ["xuefu-exterior", "学府校区门脸"],
    ["xuefu-classroom", "学府校区教室"],
    ["xuefu-corridor", "学府校区教学动线"],
    ["xuefu-lounge", "学府校区休息区"],
    ["xuefu-reception", "学府校区前台"],
    ["jiangbei-environment", "江北校区环境"],
    ["jiangbei-reception", "江北校区前台"],
  ];
  let index = 0;

  function render(nextIndex) {
    index = (nextIndex + photos.length) % photos.length;
    const [name, title] = photos[index];
    image.src = `./assets/campus/${name}-1600.webp`;
    image.alt = title;
    count.textContent = `${index + 1} / ${photos.length}`;
    caption.textContent = title;
  }

  function open(nextIndex) {
    render(nextIndex);
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function close() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  $$('[data-campus-photo-index]').forEach((trigger) => {
    trigger.addEventListener("click", () => open(Number(trigger.dataset.campusPhotoIndex) || 0));
  });
  $("[data-campus-gallery-prev]").addEventListener("click", () => render(index - 1));
  $("[data-campus-gallery-next]").addEventListener("click", () => render(index + 1));
  $("[data-campus-gallery-close]").addEventListener("click", close);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") render(index - 1);
    if (event.key === "ArrowRight") render(index + 1);
    if (event.key === "Escape") close();
  });
}

function initOptions() {
  optionList($("#schoolCity"), DATA.cities, "全部城市");
  optionList($("#recommendCity"), DATA.cities, "全部城市");
  optionList($("#schoolType"), DATA.school_types, "全部性质");
  optionList($("#recommendType"), DATA.school_types, "全部性质");
}

function initMeta() {
  $("#recordCount").textContent = `${DATA.program_count || DATA.majors.length} 个`;
  $("#dataMeta").textContent = `${DATA.schools.length} 所本科院校 / ${DATA.majors.length} 个招生专业 / ${DATA.junior_majors.length} 个专科专业可查`;
}

function bindEvents() {
  $("#schoolSearchBtn").addEventListener("click", runSchoolSearch);
  $("#resultGroupToggle").addEventListener("change", (event) => {
    resultState.groupBySchool = event.target.checked;
    rerenderDirectionResults();
  });
  $("#resultSortSelect").addEventListener("change", (event) => {
    resultState.scoreSort = event.target.value;
    rerenderDirectionResults();
  });
  $("#schoolResetBtn").addEventListener("click", () => {
    ["schoolKeyword", "scoreMin", "scoreMax"].forEach((id) => {
      $(`#${id}`).value = "";
    });
    $("#schoolCity").value = "";
    $("#schoolType").value = "";
    $("#schoolYear").value = "2026";
    updateMobileFilterSummary();
    runSchoolSearch();
  });
  $("#recommendBtn").addEventListener("click", runRecommend);
  $("#targetBtn").addEventListener("click", runTarget);
  $("#mappingBtn").addEventListener("click", runMapping);
  ["schoolCity", "schoolType", "schoolYear"].forEach((id) => {
    $(`#${id}`).addEventListener("change", runSchoolSearch);
  });
  ["scoreMin", "scoreMax"].forEach((id) => {
    $(`#${id}`).addEventListener("keydown", (event) => {
      if (event.key === "Enter") runSchoolSearch();
    });
  });
  ["schoolKeyword", "recommendMajor", "targetMajor", "mappingMajor"].forEach((id) => {
    $(`#${id}`).addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      if (id === "schoolKeyword") runSchoolSearch();
      if (id === "recommendMajor") runRecommend();
      if (id === "targetMajor") runTarget();
      if (id === "mappingMajor") runMapping();
    });
  });
}

function init() {
  initLayoutMode();
  initTabs();
  initSlider();
  initCampus();
  initCampusGallery();
  initOptions();
  initMeta();
  initSuggests();
  initMobileFilters();
  initMobileSortPanel();
  bindEvents();
  runSchoolSearch();
}

init();
