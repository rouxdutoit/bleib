from hashlib import sha256
from pathlib import Path
import json
import re
import sys
from zipfile import ZipFile, ZipInfo


DIST = Path('dist')
VERSION = json.loads(Path('package.json').read_text())['version']
FILES = {
    'manifest.json', 'background.js', 'content.js', 'panel.js', 'owner.js',
    'vault-proof-worker.js', 'design.css', 'popup.html', 'options.html',
    'fill.html', 'owner.html', 'LICENSE', 'LICENSE-argon2-browser', 'LICENSE-argon2-reference', 'SUPPORT.txt',
    '_locales/en/messages.json', '_locales/de/messages.json',
    'picker/save-static.bin', 'picker/request-static.bin',
    'fonts/OFL.txt', 'fonts/inter-latin-variable.woff2',
    'owner-icons/LICENSE.txt', 'owner-icons/claude-color.svg',
    'owner-icons/gemini.svg', 'owner-icons/openai.svg',
} | {
    f'icons/{size}{theme}.png'
    for size in (16, 19, 32, 38, 48, 96, 128) for theme in ('', '-light')
}
ARCHIVES = (
    ('chrome', 'chrome-web-store', '.zip'),
    ('chrome', 'chrome-pilot', '.zip'),
    ('firefox', 'firefox-amo', '.xpi'),
)


def browser_files(browser):
    return FILES | ({'site-installation-marker.js'} if browser == 'firefox' else set())


def archive_path(label, suffix):
    return DIST / 'store' / f'bleib-{VERSION}-{label}{suffix}'


def release_file(browser, label, name):
    contents = (DIST / browser / name).read_bytes()
    if name == 'manifest.json' and label == 'chrome-web-store':
        manifest = json.loads(contents)
        del manifest['key']
        return (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return contents


def create_archives():
    (DIST / 'store').mkdir(exist_ok=True)
    for browser, label, suffix in ARCHIVES:
        path = archive_path(label, suffix)
        with ZipFile(path, 'w') as archive:
            # Fixed timestamps, mode and ordering make the stored ZIP reproducible.
            for name in sorted(browser_files(browser)):
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, release_file(browser, label, name))
        print(f'{sha256(path.read_bytes()).hexdigest()}  {path}')


def check_archives():
    for browser, label, suffix in ARCHIVES:
        path = archive_path(label, suffix)
        root = DIST / browser
        built = {file.relative_to(root).as_posix() for file in root.rglob('*') if file.is_file()}
        expected = browser_files(browser)
        assert built == expected, f'Unexpected build files in {root}: {sorted(built ^ expected)}'
        with ZipFile(path) as archive:
            assert archive.namelist() == sorted(browser_files(browser)), f'Unexpected files in {path}'
            assert archive.read('SUPPORT.txt') == Path('assets/SUPPORT.txt').read_bytes()
            for name in expected:
                assert archive.read(name) == release_file(browser, label, name), name
                if name.endswith('.js'):
                    assert not re.search(rb'bleibFixtureOwner|bleibPreviewOwner|http://127\.0\.0\.1|http://localhost:4400', archive.read(name)), name
            manifest = json.loads(archive.read('manifest.json'))
            assert manifest['version'] == VERSION
            assert 'update_url' not in manifest
            for field in ('name', 'short_name', 'description'):
                assert 'chrome' not in manifest.get(field, '').casefold(), field
            for locale in ('en', 'de'):
                messages = json.loads(archive.read(f'_locales/{locale}/messages.json'))
                description = messages['extensionDescription']['message']
                assert 0 < len(description) <= 132
                assert 'chrome' not in description.casefold(), locale
            assert manifest['optional_host_permissions'] == [
                'https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*',
            ]
            assert 'host_permissions' not in manifest
            assert ('key' in manifest) == (label == 'chrome-pilot')
            if label == 'chrome-pilot':
                public_key = Path('assets/chrome-pilot-key.txt').read_text().strip()
                assert manifest['key'] == public_key
            if browser == 'chrome':
                assert manifest['externally_connectable'] == {'matches': ['https://bleib.dev/*']}
                assert 'content_scripts' not in manifest
            if browser == 'firefox':
                assert manifest['content_scripts'][0]['matches'] == ['https://bleib.dev/*']
                assert 'externally_connectable' not in manifest
                gecko = manifest['browser_specific_settings']['gecko']
                assert (gecko['id'], gecko['strict_min_version']) == ('bleib@bleib.dev', '140.0')
        print(f'Checked release contents: {path}')


if __name__ == '__main__':
    if '--check' not in sys.argv:
        create_archives()
    check_archives()
