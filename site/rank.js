(() => {
  const panel = document.getElementById('rankPanel');
  if (!panel) return;
  const data = window.HLJZSB_RANKS_2026 || {};
  panel.innerHTML = `
    <form id='rankForm' autocomplete='off'>
      <label><span>考生类型</span><select id='rankGroup'><option value='ordinary'>普通</option><option value='special'>特殊</option></select></label>
      <label><span>类别代码</span><input id='rankCode' inputmode='numeric' list='rankCodes' value='01' placeholder='输入或选择代码'></label>
      <datalist id='rankCodes'></datalist>
      <label><span>总分（选填）</span><input id='rankScore' type='search' inputmode='numeric' placeholder='全部分段'></label>
      <button id='rankSearch' type='submit'>查询</button><button id='rankReset' type='button'>重置</button>
    </form>
    <div id='rankResults' tabindex='-1'>
      <div class='rank-heading'><strong id='rankTitle' role='status'></strong><button id='rankCsv' type='button'>导出 CSV</button></div>
      <div id='rankOutput'></div>
      <button id='rankMore' type='button' aria-controls='rankOutput'></button>
      <p>累计人数为同类型、同类别中达到该分数及以上的人数，不代表录取分数。</p>
    </div>`;
  const get = id => panel.querySelector('#rank' + id);
  const group = get('Group'), code = get('Code'), score = get('Score');
  const more = get('More'), csv = get('Csv'), output = get('Output');
  const headers = ['考生类型', '类别代码', '类别名称', '分数', '本段人数', '累计人数'];
  const normalized = () => code.value.trim().replace(/^(\d)$/, '0$1');
  let rows = [], context = [], expanded = false;

  function render() {
    more.hidden = rows.length <= 10;
    more.setAttribute('aria-expanded', String(expanded));
    more.textContent = expanded ? '收起结果' : `查看全部结果（${rows.length} 条）`;
    if (!rows.length) return;
    const table = document.createElement('table');
    table.setAttribute('aria-label', context.join(' · ') + ' 一分一段');
    const head = table.createTHead().insertRow();
    for (const label of headers.slice(3)) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      head.append(th);
    }
    const body = table.createTBody();
    for (const row of expanded ? rows : rows.slice(0, 10)) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
    output.replaceChildren(table);
  }

  function refresh() {
    const key = normalized(), points = score.value.trim();
    const entry = /^\d{2}$/.test(key) && data[group.value]?.[key];
    context = [group.selectedOptions[0].text, key, entry?.name].filter(Boolean);
    rows = (entry?.rows || []).filter(([s]) => !points || String(s) === points);
    expanded = false;
    csv.disabled = !rows.length;
    get('Title').textContent = `2026 · ${context.join(' · ')}（${rows.length} 条）`;
    if (!rows.length) {
      output.textContent = !data[group.value] ? '该类型分段数据未加载' : !key ? '请输入类别代码'
        : !entry ? '该考生类型无此类别记录' : '该类别没有此分数的分段记录';
    }
    render();
  }

  function changeGroup() {
    const entries = data[group.value] || {};
    get('Codes').replaceChildren(...Object.keys(entries).sort().map(key => new Option(entries[key].name, key)));
    refresh();
  }
  group.onchange = changeGroup;
  code.oninput = score.oninput = refresh;
  code.onblur = () => { code.value = normalized(); };
  get('Form').onsubmit = event => {
    event.preventDefault();
    code.value = normalized();
    refresh();
    get('Results').focus();
  };
  get('Reset').onclick = () => {
    get('Form').reset();
    changeGroup();
  };
  more.onclick = () => {
    expanded = !expanded;
    render();
    if (!expanded) get('Results').scrollIntoView({block: 'nearest'});
  };
  csv.onclick = () => {
    const lines = [headers, ...rows.map(row => [...context, ...row])];
    const text = lines.map(line => line.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF', text], {type: 'text/csv;charset=utf-8'}));
    link.download = `2026一分一段-${context[0]}-${context[1]}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  changeGroup();
})();
