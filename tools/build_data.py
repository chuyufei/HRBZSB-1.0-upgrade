'''Requires openpyxl and xlrd. Use --check for read-only verification.'''
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT.parent
BOOK = BASE / '2.0参考资料/黑龙江省2027年专升本考试招生专业对接表.xlsx'


def load(path):
    return json.loads(path.read_text(encoding='utf8').split('=', 1)[1].strip().removesuffix(';'))


def norm(s):
    return unicodedata.normalize('NFKC', s)


def unique(rows, key):
    return sorted({r[key] for r in rows if r[key]})


def read_courses(sheet):
    courses, foreign = {}, []
    for n, (key, label, subject, textbook) in enumerate(sheet.values, 1):
        if n == 1 or (key is None and subject in (None, '考试科目')) or key == '外语公共课（公共必修课）':
            continue
        match = re.fullmatch(r'\[([0-9]{1,2})\](.+)', subject or '')
        if not match or not isinstance(textbook, str) or not textbook.strip():
            raise ValueError(f'Invalid course or textbook at row {n}')
        entry = dict(code=match[1], name=match[2], textbook=textbook, source_row=n)
        if key is None:
            foreign.append(entry)
            continue
        code = str(key).zfill(2)
        if code in courses or not label:
            raise ValueError(f'Invalid category at row {n}')
        # Only 19 and 30 wrap within a single name. Other lines separate majors.
        separator = '' if code in ('19', '30') else '、'
        category = separator.join(line.strip() for line in label.splitlines())
        courses[code] = dict(entry, categoryName=category, source_attachment=5)
    if (sorted(courses) != [f'{i:02}' for i in range(1, 55)]
            or unique(courses.values(), 'code') != [f'{i:02}' for i in range(1, 21)]
            or [item['code'] for item in foreign] != ['1', '2', '3']):
        raise ValueError('Unexpected attachment 5 coverage')
    return courses, foreign


def build():
    records = load(BASE / 'data/history/legacy-v5/data.js')['records']
    mappings = []
    book = openpyxl.load_workbook(BOOK, read_only=True)
    sheet = '附件5-考试科目及教材'
    courses, foreign = read_courses(book[sheet])
    for n, row in enumerate(book['专业对接表'].iter_rows(min_row=2, values_only=True), 2):
        school, name, major, years, target = row
        school = str(school).zfill(4)
        code, label = target.split(maxsplit=1)
        code = code.zfill(2)
        if not (len(school) == 4 and school.isdigit() and name and major and str(years) in ('2', '3')
                and norm(label) == norm(courses[code]['categoryName'])):
            raise ValueError(f'Invalid mapping row {n}')
        mappings.append(dict(source_row_no=n, junior_school_code=school, junior_school_name=name,
                             junior_major_name=major, junior_study_years=int(years),
                             category_code=code, target_categories=label))
    book.close()
    programs = unique(records, 'program_key')
    schools = unique(mappings, 'junior_school_name')
    school_codes = unique(mappings, 'junior_school_code')
    majors = unique(mappings, 'junior_major_name')
    codes = unique(mappings, 'category_code')
    historical = unique(records, 'category_code')
    subjects = unique(courses.values(), 'name')
    counts = tuple(map(len, (records, programs, mappings, schools, majors, codes, historical, courses, subjects)))
    unmatched = sorted(set(codes) - set(historical))
    if counts != (881, 432, 2261, 46, 566, 50, 53, 54, 20) or len(school_codes) != 47 or unmatched:
        raise ValueError(f'Unexpected coverage: {counts}, {unmatched}')
    conflicts = Counter(r['category_code'] for r in records if norm(r['major_category'])
                        != norm(courses[r['category_code']]['categoryName']))
    differences = Counter(r['category_code'] for r in records if r['foundation_subject']
                          != courses[r['category_code']]['name'])
    audit = dict(category_code_count=len(courses), mapping_category_code_count=len(codes),
                 record_category_code_count=len(historical), unmatched_mapping_codes=unmatched,
                 junior_school_count=len(school_codes), junior_school_name_count=len(schools), junior_major_count=len(majors),
                 category_name_conflicts=conflicts, foundation_subject_differences=differences)
    print(counts, audit, Counter(m['category_code'] for m in mappings if m['category_code'] in ('51','52','53')))
    source = dict(year=2027, source_file=BOOK.name, source_sha256=sha256(BOOK.read_bytes()).hexdigest())
    sources = dict(records=dict(source_file='data/history/legacy-v5/data.js'),
                   mapping=dict(source, sheet='专业对接表'),
                   courses=dict(source, sheet=sheet, source_attachment=5))
    return dict(schools=unique(records, 'school_name'), majors=unique(records, 'major_name'),
                cities=unique(records, 'city'), school_types=unique(records, 'school_type'),
                sources=sources, records=records, record_count=len(records), program_count=len(programs),
                mappings=mappings, mapping_count=len(mappings), junior_schools=schools, junior_majors=majors,
                coursesByCategory=courses, foreignCourses=foreign, category_codes=sorted(courses),
                category_names=unique(courses.values(), 'categoryName'), foundation_subjects=subjects,
                mapping_category_codes=codes, record_category_codes=historical, audit=audit)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    data = json.dumps(build(), ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    subprocess.run([sys.executable, '-B', 'tools/import_ranks_2026.py', '--check'],
                   cwd=BASE, check=True, stdout=subprocess.DEVNULL)
    ranks = BASE / 'site/ranks-2026.js'
    if {k: len(v) for k, v in load(ranks).items()} != {'ordinary': 49, 'special': 44}:
        raise ValueError('Unexpected rank coverage')
    for name, content in [(ranks.name, ranks.read_bytes()),
                          ('data.js', ('window.HLJZSB_DATA = ' + data + ';\n').encode())]:
        path = ROOT / 'site' / name
        if not args.check and name == 'data.js':
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(content)
        if not path.is_file() or path.read_bytes() != content:
            raise SystemExit(f'Missing or stale: {path}')
        print(name, sha256(content).hexdigest())


if __name__ == '__main__':
    main()
