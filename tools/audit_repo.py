#!/usr/bin/env python3
"""Read-only inventory of a committed Git tree (Python 3, no dependencies)."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import subprocess


def inventory(repo, ref):
    root = subprocess.check_output(['git', '-C', str(repo), 'rev-parse', '--show-toplevel'], text=True).strip()
    commit = subprocess.check_output(['git', '-C', root, 'rev-parse', '--verify', ref + '^{commit}'], text=True).strip()
    raw = subprocess.check_output(['git', '-C', root, 'ls-tree', '-r', '-l', '-z', commit])
    files = []
    for record in raw.split(b'\0'):
        if not record:
            continue
        meta, name = record.split(b'\t', 1)
        mode, kind, oid, size = meta.decode('ascii').split()
        if kind != 'blob':
            continue
        files.append({'path': name.decode('utf-8', 'surrogateescape'), 'bytes': int(size), 'oid': oid})
    dirs = defaultdict(lambda: {'files': 0, 'bytes': 0})
    hashes = defaultdict(list)
    for f in files:
        top = f['path'].split('/')[0] if '/' in f['path'] else '(root)'
        dirs[top]['files'] += 1
        dirs[top]['bytes'] += f['bytes']
        hashes[f['oid']].append(f)
    duplicates = sorted(({'bytes_each': group[0]['bytes'], 'paths': [f['path'] for f in group], 'extra_bytes': group[0]['bytes'] * (len(group) - 1)} for group in hashes.values() if len(group) > 1), key=lambda d: (-d['extra_bytes'], d['paths']))
    return {'commit': commit, 'files': len(files), 'bytes': sum(f['bytes'] for f in files), 'directories': dict(dirs), 'duplicate_groups': len(duplicates), 'extra_files': sum(len(d['paths']) - 1 for d in duplicates), 'extra_bytes': sum(d['extra_bytes'] for d in duplicates), 'duplicates': duplicates, 'largest_files': sorted(files, key=lambda f: (-f['bytes'], f['path']))[:20]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--ref', default='HEAD')
    args = parser.parse_args()
    print(json.dumps(inventory(args.repo, args.ref), ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
