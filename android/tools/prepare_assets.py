#!/usr/bin/env python3
"""Copies the app's pages and library into the Android project's assets (app/src/main/assets/www)."""
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "android", "app", "src", "main", "assets", "www")
shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)
for f in ("index.html", "app.css", "app.js", "icon.svg", "manifest.webmanifest"):
    shutil.copy(os.path.join(ROOT, f), OUT)
for d in ("fonts", "data"):
    shutil.copytree(os.path.join(ROOT, d), os.path.join(OUT, d), ignore=shutil.ignore_patterns("*.md"))
n = sum(len(fs) for _, _, fs in os.walk(OUT))
print("assets:", n, "files")
