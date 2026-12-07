#!/usr/bin/env python3
"""Pre-publish scan: fail on any secret, concrete seat/org ID, host-specific path, or private/team leak."""
import base64, math, os, re, sys
from collections import Counter

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..'))
SELF = os.path.abspath(__file__)
SKIP_EXT = ('.key', '.header')
BIN = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff', '.woff2', '.ttf', '.otf', '.ico', '.mp4', '.mov', '.webm', '.pdf', '.zip', '.gz', '.wasm')
SKIP_DIRS = {'.git', 'node_modules', 'data'}

# Encoded private-handle / brand / internal-seat / owner-quote guard (folded from second-opinion leak_scan.py
# without embedding raw personal or team names inside the public scanner source itself).
_LEAK_B64 = 'XGIoc3BhZ3N8c3BsYXNoWy0gXT9wbGF5XHcqfHBvbHltYXJrZXR8c3Rva2FzdGljfG11ZWZmfGRyYWZ0a2luZ3N8Y2hyaXNtYWNtaW5pfGJlYWNvbnxtb250eXxtYXJhfHNraXBwZXJ8dGhvcnB8cHJpc218cXVpbm58a2VlbHx2YWxlfHJvb2t8dm9sdHxuYXNofG1hcmluYSlcYnxcYnRoZSBvd25lclxiIFxkfGkganVzdCBnZXQgaWdub3JlZHxcYmNocmlzXGJ8XGIoPzptdXNlKD8hdW0pfGNhcmJvbnxuZW9uKXxcYmhhbmR5XGJ8bmVlZHMtY2hyaXN8c2tpcHBlcig/PVtBLVpfXSl8ZG9tYWluIGhhbmR5fFx3Ky1oYW5keS1cdyt8XGJvd25lciBub3RlXGJ8XGJvd25lciBcKD9cZHsxLDJ9L1xkezEsMn0='
_LEAK_RX = re.compile(base64.b64decode(_LEAK_B64).decode("utf-8"), re.I)
_ALLOW_B64 = 'Y3liZXJwdW5rIG5lb258S2VlcCBTdGFmZm1vciBoYW5keXxiZWFjb24tZW5ncmF2aW5nfHRocm91Z2ggYSBwcmlzbXxuYXZpZ2F0b3JcLnNlbmRCZWFjb258IyMgT3duZXIgbm90ZXxPd25lciBub3RlOiBcJFx7'
_ALLOW_RX = re.compile(base64.b64decode(_ALLOW_B64).decode("utf-8"), re.I)

SECRET_PAT = [
    ('anthropic-key', re.compile(r'sk-ant-[A-Za-z0-9_\-]{20,}')),
    ('openai-key', re.compile(r'\bsk-(?:proj-)?[A-Za-z0-9_\-]{32,}')),
    ('stripe-secret', re.compile(r'\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}')),
    ('stripe-publishable', re.compile(r'\bpk_(?:live|test)_[A-Za-z0-9]{16,}')),
    ('stripe-webhook', re.compile(r'\bwhsec_[A-Za-z0-9]{16,}')),
    ('github-token', re.compile(r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}')),
    ('slack-token', re.compile(r'\bxox[abprs]-[A-Za-z0-9\-]{10,}')),
    ('aws-key', re.compile(r'\bAKIA[0-9A-Z]{16}\b')),
    ('google-api-key', re.compile(r'\bAIza[0-9A-Za-z_\-]{35}\b')),
    ('private-key-block', re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----')),
    ('jwt', re.compile(r'\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}')),
    ('bearer-literal', re.compile(r'[Bb]earer\s+[A-Za-z0-9_\-\.=]{24,}')),
]

IDENT_PAT = [
    ('host-home-path', re.compile('/' + 'Users/' + r'[A-Za-z0-9._-]+/')),
    ('host-volume-path', re.compile(r'/Volumes/(?!Work/|Antigravity/|\.\.\.)[A-Za-z0-9._ -]+/')),
    ('personal-email', re.compile(r'@gmail\.com|@icloud\.com')),
    ('org-seat-ws-id', re.compile(r'\b(?:org|seat|ws)_[a-z2-7]{20}\b')),
    ('uuid', re.compile(r'\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b')),
    ('discord-snowflake', re.compile(r'(?<![\w.])\d{17,20}(?![\w.])')),
    ('hosted-domain', re.compile(r'(?<![a-z0-9-])(?:[a-z0-9.-]*\.)?staffmor\.com(?![a-z0-9-])')),
    ('local-port-4871/4317', re.compile(r'(?:127\.0\.0\.1|localhost):(?:4871|4317)')),
    ('private-or-team-leak', _LEAK_RX),
]

hits = []
for dirpath, dirnames, filenames in os.walk(ROOT):
    dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
    for name in filenames:
        fp = os.path.join(dirpath, name)
        rel = os.path.relpath(fp, ROOT)
        if os.path.abspath(fp) == SELF or name.startswith('prepublish-scan'): continue
        if _LEAK_RX.search(rel.replace('_', ' ').replace('-', ' ')): hits.append((rel, 0, 'filename:private-or-team-leak'))
        if fp.endswith(SKIP_EXT) or fp.lower().endswith(BIN): continue
        try: data = open(fp, 'rb').read()
        except Exception: continue
        if b'\0' in data[:4000]: continue
        text = data.decode('utf-8', 'replace')
        for i, line in enumerate(text.splitlines(), 1):
            line = line[:20000]
            for kind, rx in SECRET_PAT:
                for _ in rx.finditer(line):
                    if kind == 'bearer-literal' and ('regex' in line.lower() or 'redact' in line.lower()): continue
                    hits.append((rel, i, 'secret:' + kind))
            for kind, rx in IDENT_PAT:
                for m in rx.finditer(line):
                    if kind == 'private-or-team-leak' and _ALLOW_RX.search(line[max(0, m.start()-40):m.end()+40]): continue
                    hits.append((rel, i, 'identity:' + kind))

for rel, i, kind in hits:
    print(f'{rel}:{i}: {kind}')
print(f'prepublish-scan: {len(hits)} hit(s)')
sys.exit(1 if hits else 0)
