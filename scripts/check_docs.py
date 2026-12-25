"""Check the relative Markdown links used by the project with no network calls."""

import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

root = Path(__file__).resolve().parents[1]
files = [
    *root.glob("*.md"),
    *(root / "docs").rglob("*.md"),
    *(root / ".github").rglob("*.md"),
]
errors = []
checked = 0
for file in files:
    content = file.read_text(encoding="utf-8")
    in_block = False
    for number, line in enumerate(content.splitlines(), 1):
        if line.lstrip().startswith("```"):
            in_block = not in_block
            continue
        if in_block:
            continue
        for link in re.findall(r"\]\(([^)\s]+)\)", line):
            url = urlsplit(link)
            if url.scheme or url.netloc or not url.path:
                continue
            target = (file.parent / unquote(url.path)).resolve()
            checked += 1
            if not target.is_relative_to(root) or not target.is_file():
                errors.append(f"{file.relative_to(root)}:{number} -> {link}")
    if in_block:
        errors.append(f"{file.relative_to(root)}: unclosed code block")
if errors:
    raise SystemExit("\n".join(errors))
print(f"{len(files)} Markdown files, {checked} local file links OK")
