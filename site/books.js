(() => {
  const panel = document.getElementById('booksPanel');
  const tab = document.querySelector('[data-tab=books]');
  if (!panel || !tab) return;
  const data = window.HLJZSB_DATA || {};
  const professional = Object.entries(data.coursesByCategory || {}).sort(([a], [b]) => a.localeCompare(b))
    .map(([category, course]) => ({ ...course, category }));
  const foreign = data.foreignCourses || [];
  panel.innerHTML = `
    <button type='button' id='booksBack' hidden>← 返回原结果</button>
    <div class='books-switch' role='group' aria-label='课程类型'>
      <button type='button' id='booksProfessional'>专业基础课</button>
      <button type='button' id='booksForeign'>外语公共课</button>
    </div>
    <form id='booksForm' autocomplete='off'>
      <label><span>类别代码或名称</span><input id='booksCategory' list='booksCategories' placeholder='如 01 或美术学'></label>
      <label><span>科目码</span><input id='booksCode' list='booksCodes' inputmode='numeric' placeholder='如 20'></label>
      <label><span>关键词</span><input type='search' id='booksKeyword' placeholder='科目、书名、作者、出版社'></label>
      <datalist id='booksCategories'></datalist><datalist id='booksCodes'></datalist>
      <button id='booksSearch' type='submit'>查询</button><button id='booksReset' type='button'>重置</button>
    </form>
    <div class='books-tools'><strong id='booksCount' role='status'></strong>
      <button id='booksAll' type='button'>浏览全部</button><button id='booksCsv' type='button'>导出 CSV</button>
    </div>
    <div id='booksResults' tabindex='-1'></div>`;
  const get = key => panel.querySelector('#books' + key);
  const category = get('Category'), code = get('Code'), keyword = get('Keyword');
  const results = get('Results'), back = get('Back'), csv = get('Csv');
  const clean = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s/g, '');
  const categoryKey = () => clean(category.value).replace(/^(\d)$/, '0$1');
  const subjectKey = value => clean(value).replace(/^\[(\d+)\]$/, '$1').replace(/^0+(?=\d)/, '');
  let isForeign = false, matches = [], origin = null;
  for (const row of professional) get('Categories').append(new Option(row.categoryName, row.category));

  function add(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function refresh() {
    const key = categoryKey(), subject = subjectKey(code.value);
    const words = keyword.value.trim().split(/\s+/).map(clean);
    matches = (isForeign ? foreign : professional).filter(row => {
      if (!isForeign && key && (/^\d+$/.test(key) ? row.category !== key : !clean(row.categoryName).includes(key))) return false;
      if (subject && subjectKey(row.code) !== subject) return false;
      const text = clean(row.name) + clean(row.textbook);
      return words.every(word => text.includes(word));
    });
    // Combine identical reading lists only for display; CSV retains each category.
    const lists = new Map();
    for (const row of matches) {
      const id = JSON.stringify([row.code, row.name, row.textbook]);
      if (!lists.has(id)) lists.set(id, []);
      lists.get(id).push(row);
    }
    results.replaceChildren();
    const subjects = new Set(matches.map(row => row.code));
    get('Count').textContent = `2027 · ${subjects.size} 门科目` + (isForeign ? '' : ` · ${matches.length} 个类别`);
    csv.disabled = !matches.length;
    if (!matches.length) add(results, 'p', '未找到匹配的科目教材，请调整筛选条件或浏览全部。');
    for (const rows of lists.values()) {
      const row = rows[0];
      const article = add(results, 'article', '');
      if (!isForeign) add(article, 'p', '专业类别：' + rows.map(item => `${item.category} ${item.categoryName}`).join('；'));
      add(article, 'h3', `考试科目：[${row.code}] ${row.name}`);
      add(article, 'small', '指导教材');
      const text = add(article, 'div', '');
      for (const part of (row.textbook || '暂无教材信息').split(/(《[^》]+》)/g)) {
        if (part.startsWith('《')) add(text, 'strong', part);
        else text.append(part);
      }
    }
  }

  function selectSection(next, initial = '') {
    isForeign = next;
    get('Professional').setAttribute('aria-pressed', String(!next));
    get('Foreign').setAttribute('aria-pressed', String(next));
    category.parentElement.hidden = category.disabled = next;
    category.value = initial;
    code.value = keyword.value = '';
    const options = new Map((next ? foreign : professional).map(row => [row.code, row.name]));
    get('Codes').replaceChildren(...Array.from(options, ([id, name]) => new Option(name, id)));
    refresh();
  }
  get('Professional').onclick = () => selectSection(false);
  get('Foreign').onclick = () => selectSection(true);
  get('Reset').onclick = get('All').onclick = () => selectSection(isForeign);
  get('Form').oninput = refresh;
  category.onblur = () => { if (/^\d+$/.test(categoryKey())) category.value = categoryKey(); };
  get('Form').onsubmit = event => {
    event.preventDefault();
    refresh();
    results.focus();
  };
  csv.onclick = () => {
    const section = isForeign ? '外语公共课' : '专业基础课';
    const rows = [['课程类型', '类别代码', '类别名称', '科目码', '科目名称', '教材'],
      ...matches.map(row => [section, row.category, row.categoryName, row.code, row.name, row.textbook])];
    const text = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF', text], {type: 'text/csv;charset=utf-8'}));
    link.download = `2027-${section}-科目教材.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  window.openCourseBooks = (categoryCode, button) => {
    const active = document.querySelector('[data-tab].is-active');
    if (active && active !== tab) origin = {tab: active, button, top: window.scrollY, left: window.scrollX};
    back.hidden = !origin;
    tab.click();
    selectSection(false, String(categoryCode).trim().padStart(2, '0'));
    panel.scrollIntoView({block: 'start', behavior: 'instant'});
    back.focus({preventScroll: true});
  };
  back.onclick = () => {
    if (!origin) return;
    const {tab: previous, button, top, left} = origin;
    origin = null;
    back.hidden = true;
    previous.click();
    (button?.isConnected ? button : previous).focus({preventScroll: true});
    window.scrollTo({top, left, behavior: 'instant'});
  };
  selectSection(false);
})();
