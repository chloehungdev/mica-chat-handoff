from html import escape
from pathlib import Path
from urllib.parse import quote

here = Path(__file__).resolve().parent
bookmark = 'javascript:' + quote((here / 'bookmark.js').read_text(), safe="(),.;-_'")
template = (here / 'start.html').read_text()
(here.parent / 'docs' / 'index.html').write_text(template.replace('BOOKMARK_URL', escape(bookmark, quote=True)))
