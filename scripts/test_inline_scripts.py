"""Parse executable inline scripts without running page code or requesting any URLs."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import sys

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks = []
        self.kind = None

    def handle_starttag(self, tag, attrs):
        if tag != 'script':
            return
        attrs = dict(attrs)
        kind = (attrs.get('type') or '').split(';')[0].strip().lower()
        if 'src' not in attrs and (kind in ('', 'module') or kind.endswith(('/javascript', '/ecmascript'))):
            self.kind = 'module' if kind == 'module' else 'commonjs'
            self.blocks.append((self.getpos()[0], self.kind, []))

    def handle_data(self, data):
        if self.kind:
            self.blocks[-1][2].append(data)

    def handle_endtag(self, tag):
        if tag == 'script':
            self.kind = None

pages = sorted(p for p in Path('.').rglob('*.html') if not {'node_modules', 'artifacts', '.git'} & set(p.parts)
               and p.parts[:2] != ('android-app', 'www'))
assert Path('side-games/how-to-play.html') in pages
errors = count = 0
for page in pages:
    parser = Scripts()
    parser.feed(page.read_text(encoding='utf-8'))
    parser.close()
    if parser.kind:
        sys.exit(f'{page}: kapanmamış script')
    for line, kind, chunks in parser.blocks:
        count += 1
        check = subprocess.run(['node', '--check', '--input-type=' + kind], text=True,
                               input='\n' * (line - 1) + ''.join(chunks), capture_output=True)
        if check.returncode:
            errors += 1
            print(page, check.stderr.replace('[stdin]', str(page)), file=sys.stderr)
print(f'{len(pages)} HTML, {count} betik, {errors} hata')
sys.exit(bool(errors or not count))
