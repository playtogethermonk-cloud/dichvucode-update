#!/usr/bin/env python3
"""Allowlist-only SMMPanel2 MySQL dump preview/export; never writes DB or secrets.

Examples:
  python scripts/smm-legacy-sanitize.py --source-zip /path/smmpanel2.zip --supplier-id 1
  python scripts/smm-legacy-sanitize.py --source-zip /path/smmpanel2.zip --supplier-id 1 --out /tmp/smm-sanitized.json

The output contains ONLY categories/services, NEVER users, orders, supplier API keys, or wallets.
"""
import argparse
import hashlib
import html
import json
import re
import sys
import zipfile
from pathlib import Path

ALLOWED_TABLES = ('categories', 'services')
INSERT_RE = re.compile(r'INSERT INTO `(categories|services)`\s*\(([^)]+)\)\s*VALUES\s*', re.I)
MAX_DUMP_BYTES = 10_000_000


def tuples_from_values(source, start):
    """Read MySQL escaped single-quoted scalar tuples, no evaluation, no SQL execution."""
    pos = start
    length = len(source)
    while pos < length:
        while pos < length and source[pos].isspace():
            pos += 1
        if pos < length and source[pos] == ';':
            return
        if source[pos] == ',':
            pos += 1
            continue
        if source[pos] != '(':
            raise ValueError('INSERT tuple không hợp lệ')
        pos += 1
        values = []
        while True:
            while pos < length and source[pos].isspace():
                pos += 1
            if pos >= length:
                raise ValueError('SQL bị cắt')
            if source[pos] == "'":
                pos += 1
                buf = []
                while pos < length:
                    c = source[pos]
                    if c == '\\':
                        pos += 1
                        if pos >= length:
                            raise ValueError('Escape SQL bị cắt')
                        escaped = source[pos]
                        buf.append({'n': '\n', 'r': '\r', 't': '\t', '0': '\x00', 'Z': '\x1a'}.get(escaped, escaped))
                        pos += 1
                    elif c == "'":
                        if pos + 1 < length and source[pos + 1] == "'":
                            buf.append("'")
                            pos += 2
                        else:
                            pos += 1
                            break
                    else:
                        buf.append(c)
                        pos += 1
                else:
                    raise ValueError('Chuỗi SQL thiếu dấu đóng')
                values.append(''.join(buf))
            else:
                end = pos
                while end < length and source[end] not in ',)':
                    end += 1
                literal = source[pos:end].strip()
                if not re.fullmatch(r'NULL|-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?', literal, re.I):
                    raise ValueError('Kiểu giá trị SQL không được hỗ trợ')
                values.append(None if literal.upper() == 'NULL' else literal)
                pos = end
            while pos < length and source[pos].isspace():
                pos += 1
            if source[pos] == ',':
                pos += 1
                continue
            if source[pos] == ')':
                pos += 1
                yield values
                break
            raise ValueError('Phân cách SQL không hợp lệ')
    raise ValueError('INSERT SQL thiếu dấu ;')


def read_rows(text, table):
    result = []
    for match in INSERT_RE.finditer(text):
        if match.group(1).lower() != table:
            continue
        columns = re.findall(r'`([^`]+)`', match.group(2))
        if len(columns) != len(set(columns)):
            raise ValueError('SQL chứa cột trùng')
        for row in tuples_from_values(text, match.end()):
            if len(row) != len(columns):
                raise ValueError(f'SQL {table} thiếu cột')
            result.append(dict(zip(columns, row)))
            if len(result) > 20_000:
                raise ValueError('Số bản ghi vượt giới hạn')
    return result


def text_only(raw, maxlen):
    value = html.unescape(str(raw or ''))
    value = re.sub(r'<[^>]*>', '', value)
    value = re.sub(r'[\x00-\x1f\x7f]', ' ', value)
    return ' '.join(value.split())[:maxlen]


def integer(raw, minimum, maximum):
    s = str(raw)
    if not re.fullmatch(r'[0-9]{1,10}', s):
        raise ValueError('Số nguyên không hợp lệ')
    n = int(s)
    if not minimum <= n <= maximum:
        raise ValueError('Số nguyên ngoài phạm vi')
    return n


def price_text(raw):
    s = str(raw or '')
    if not re.fullmatch(r'(0|[1-9][0-9]{0,11})(?:\.[0-9]{1,12})?', s):
        raise ValueError('Giá không an toàn hoặc không phải thập phân')
    if float(s) <= 0:
        raise ValueError('Giá không dương')
    return s


def sanitize_dump(source: str, supplier_id: int):
    raw_services = read_rows(source, 'services')
    raw_categories = read_rows(source, 'categories')
    services, rejects = [], 0
    seen = set()
    for row in raw_services:
        try:
            if integer(row.get('supplier_id'), 0, 999999999) != supplier_id:
                continue
            legacy_id = integer(row.get('id'), 1, 999999999)
            category_id = integer(row.get('category_id'), 1, 999999999)
            if legacy_id in seen:
                raise ValueError('Trùng ID dịch vụ cũ')
            name = text_only(row.get('name'), 250)
            if not name:
                raise ValueError('Thiếu tên dịch vụ')
            minq, maxq = integer(row.get('min'), 1, 1_000_000_000), integer(row.get('max'), 1, 1_000_000_000)
            if maxq < minq:
                raise ValueError('Min > Max')
            rate = price_text(row.get('price'))
            services.append({ 'legacyId': legacy_id, 'categoryLegacyId': category_id,
                'name': name, 'type': text_only(row.get('type'), 48) or 'Other',
                'min': minq, 'max': maxq, 'ratePerThousand': rate,
                'requiresPriceReview': True })
            seen.add(legacy_id)
        except ValueError:
            rejects += 1
    used = {row['categoryLegacyId'] for row in services}
    categories = []
    category_seen = set()
    for row in raw_categories:
        try:
            legacy_id = integer(row.get('id'), 1, 999999999)
            if legacy_id not in used:
                continue
            if legacy_id in category_seen:
                raise ValueError('Trùng ID danh mục cũ')
            name = text_only(row.get('name'), 120)
            if not name:
                raise ValueError('Thiếu tên danh mục')
            categories.append({ 'legacyId': legacy_id, 'name': name })
            category_seen.add(legacy_id)
        except ValueError:
            rejects += 1
    # No orphaned services are ever imported.
    valid_services = [row for row in services if row['categoryLegacyId'] in category_seen]
    rejects += len(services) - len(valid_services)
    return { 'format': 'vnhost-smm-catalog-v1', 'supplierLegacyId': supplier_id,
        'categories': categories, 'services': valid_services,
        'statistics': { 'sourceCategories': len(raw_categories), 'sourceServices': len(raw_services),
          'selectedServices': len(valid_services), 'selectedCategories': len(categories), 'rejectedRows': rejects },
        'safety': { 'containsAccounts': False, 'containsWallets': False, 'containsProviderSecrets': False,
          'autoPublish': False, 'pricesRequireReview': True } }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--sql', type=Path)
    group.add_argument('--source-zip', type=Path)
    parser.add_argument('--supplier-id', type=int, required=True)
    parser.add_argument('--out', type=Path, help='Write sanitized JSON; without --out print summary only')
    args = parser.parse_args()
    if not 0 <= args.supplier_id <= 999999999:
        parser.error('Supplier ID không hợp lệ')
    if args.source_zip:
        with zipfile.ZipFile(args.source_zip) as z:
            member = z.getinfo('smmv2.sql')
            if member.file_size > MAX_DUMP_BYTES:
                parser.error('SQL quá lớn')
            raw = z.read(member)
    else:
        if args.sql.stat().st_size > MAX_DUMP_BYTES:
            parser.error('SQL quá lớn')
        raw = args.sql.read_bytes()
    obj = sanitize_dump(raw.decode('utf8', 'replace'), args.supplier_id)
    obj['sourceSha256'] = hashlib.sha256(raw).hexdigest()
    if args.out:
        args.out.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({'sourceSha256': obj['sourceSha256'], **obj['statistics'], 'exported': bool(args.out)}, ensure_ascii=False))

if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, zipfile.BadZipFile) as exc:
        print(f'Invalid legacy dump: {exc}', file=sys.stderr)
        sys.exit(2)
