#!/usr/bin/env python3
"""Stamp a version onto every script and the stylesheet so phones fetch fresh code after a push.

GitHub Pages lets browsers cache files for 10 minutes, and Safari keeps ES modules even longer,
so a phone can run a mix of old and new code. An import map gives every module a ?v= query.
Usage: python3 tools/stamp.py   (run from the repo root before committing)
"""
import glob, json, os, re, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v = time.strftime("%Y%m%d%H%M%S")
path = os.path.join(ROOT, "index.html")
html = open(path).read()
imports = {f"./js/{os.path.basename(f)}": f"./js/{os.path.basename(f)}?v={v}" for f in sorted(glob.glob(os.path.join(ROOT, "js", "*.js")))}
block = '<script type="importmap">' + json.dumps({"imports": imports}) + "</script>"
html = re.sub(r'<script type="importmap">.*?</script>\n?', "", html, flags=re.S)
html = re.sub(r'<script type="module" src="js/main\.js[^"]*"></script>', block + f'\n<script type="module" src="js/main.js?v={v}"></script>', html)
html = re.sub(r'href="css/style\.css[^"]*"', f'href="css/style.css?v={v}"', html)
open(path, "w").write(html)
print("stamped", v, len(imports), "modules")
