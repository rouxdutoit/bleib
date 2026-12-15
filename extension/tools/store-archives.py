from hashlib import sha256
from pathlib import Path
import json
import re
import shutil
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


DIST = Path('dist')
VERSION = json.loads(Path('package.json').read_text())['version']
FILES = {
    'manifest.json', 'background.js', 'content.js', 'panel.js', 'options.js', 'owner.js',
    'vault-proof-worker.js', 'design.css', 'popup.html', 'options.html',
    'fill.html', 'owner.html', 'private-ask.html', 'private-ask.js', 'LICENSE', 'LICENSE-argon2-browser', 'LICENSE-argon2-reference', 'SUPPORT.txt',
    'THIRD-PARTY-NOTICES.txt', 'LICENSE-BIP39.txt',
    '_locales/en/messages.json', '_locales/de/messages.json',
    'picker/save-static.bin', 'picker/request-static.bin',
    'fonts/OFL.txt', 'fonts/inter-latin-variable.woff2',
    'owner-icons/LICENSE.txt', 'owner-icons/TRADEMARKS.md', 'owner-icons/claude-color.svg',
    'owner-icons/gemini-color.svg', 'owner-icons/openai.svg',
} | {
    f'icons/{size}.png'
    for size in (16, 19, 32, 38, 48, 96, 128)
}
NOTICES = 'THIRD-PARTY-NOTICES.txt'
# Shipped as files or inlined data, so esbuild's metafile does not list them.
COMPONENTS = (
    'Inter (OFL-1.1)', 'LobeHub Icons (MIT)', 'Google Material Symbols Rounded (Apache-2.0)',
    'Argon2 reference implementation (CC0-1.0 OR Apache-2.0)', 'IBM Granite Embedding 97M Multilingual R2 (Apache-2.0)',
    'BIP-39 English word list (MIT)',
)
BIP39 = Path('../wallet/docs/LICENSE-BIP39.txt')
SEPARATOR = '\n\n' + '-' * 72 + '\n\n'
ARCHIVES = (
    ('chrome', 'chrome-web-store', '.zip'),
    ('chrome', 'edge-addons', '.zip'),
    ('chrome', 'chrome-pilot', '.zip'),
    ('chrome', 'chrome-granite', '.zip'),
    ('firefox', 'firefox-amo', '.xpi'),
)
FIREFOX_ONLY = '--firefox-only' in sys.argv
if FIREFOX_ONLY:
    ARCHIVES = tuple(entry for entry in ARCHIVES if entry[0] == 'firefox')
TOUR_FILES = tuple(f'extension/test/{name}' for name in (
    'chrome-journey.mjs', 'import-calm.mjs', 'composer-receipt-journey.mjs', 'keyed-input-journey.mjs', 'policy-keys.mjs',
    'fixtures.mjs', 'chrome-session.mjs', 'gemini-model-fixture.mjs', 'stale-card-journey.mjs',
    'component-bounds.mjs', 'design-check.mjs', 'design-tokens.mjs', 'firefox.mjs', 'first-import.mjs',
    'geometry.mjs', 'import-paste.mjs', 'import-reveal.mjs', 'marionette.mjs', 'owner-design-check.mjs',
    'private-ask-helpers.mjs', 'setup-helpers.mjs', 'title-case.mjs', 'firefox-ap-fixture.js',
    'firefox-owner-fixture.js', 'firefox-session-fixture.js',
))


def browser_files(browser):
    files = FILES | {'site-installation-marker.js'}
    if browser == 'chrome':
        files |= {'picker-worker.js', 'model-host.js', 'model-host.html'}
        files |= {f'picker/granite/{name}' for name in (
            'model-config.json', 'profile.json', 'operating.json', 'tokenizer.json', 'tokenizer_config.json',
            'onnx/model_dynamic.onnx', 'request-int8.onnx', 'save-int8.onnx', 'UPSTREAM-LICENSE.txt',
            'THIRD-PARTY.md', 'LICENSE-ONNXRUNTIME', 'LICENSE-TOKENIZERS',
            'ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs',
        )}
    return files


def archive_path(label, suffix):
    return DIST / 'store' / f'bleib-{VERSION}-{label}{suffix}'


def release_file(browser, label, name):
    contents = (DIST / browser / name).read_bytes()
    if name == 'manifest.json' and label in ('chrome-web-store', 'edge-addons'):
        manifest = json.loads(contents)
        del manifest['key']
        return (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return contents


def create_archives():
    (DIST / 'store').mkdir(exist_ok=True)
    for browser in sorted({entry[0] for entry in ARCHIVES}):
        shutil.copyfile(BIP39, DIST / browser / 'LICENSE-BIP39.txt')
    for browser, label, suffix in ARCHIVES:
        path = archive_path(label, suffix)
        if label == 'edge-addons':
            shutil.copyfile(archive_path('chrome-web-store', '.zip'), path)
        else:
            with ZipFile(path, 'w') as archive:
                # Fixed timestamps, mode, ordering and compression level keep the deflated ZIP reproducible.
                for name in sorted(browser_files(browser)):
                    entry = ZipInfo(name)
                    entry.create_system = 3
                    entry.external_attr = 0o100644 << 16
                    entry.compress_type = ZIP_DEFLATED
                    archive.writestr(entry, release_file(browser, label, name), compresslevel=9)
        print(f'{sha256(path.read_bytes()).hexdigest()}  {path}')
    (DIST / 'store' / 'SHA256SUMS').write_text(checksums())


def checksums():
    paths = [archive_path(label, suffix) for _, label, suffix in ARCHIVES]
    return ''.join(f'{sha256(path.read_bytes()).hexdigest()}  {path.name}\n' for path in paths)


def licence_file(name):
    for root in (Path('node_modules'), Path('../wallet/node_modules')):
        for file in ('LICENSE', 'LICENSE.md', 'LICENSE.txt'):
            if (root / name / file).is_file():
                return (root / name / file).read_text().strip()
    return None


def check_notices(browser, notices):
    sections = {part.split('\n', 1)[0]: part for part in notices.split(SEPARATOR)}
    packages = json.loads((DIST / 'third-party' / f'{browser}.json').read_text())
    assert {'age-encryption', 'argon2-browser', 'zod'} <= {item['name'] for item in packages}, 'Bundled package list is incomplete'
    for item in packages:
        heading = f"== {item['name']} {item['version']} ({item['license']})"
        assert heading in sections, f'{NOTICES} is missing {heading}'
        text = licence_file(item['name'])
        assert text is None or text in sections[heading], f"{NOTICES} lacks the licence text of {item['name']}"
        assert len(sections[heading]) > 400, f"{NOTICES} has no licence text for {item['name']}"
    for component in COMPONENTS:
        assert f'== {component}' in sections, f'{NOTICES} is missing {component}'
        assert len(sections[f'== {component}']) > 400, f'{NOTICES} has no licence text for {component}'
    assert BIP39.read_text().strip() in sections['== BIP-39 English word list (MIT)'], f'{NOTICES} lacks the complete BIP-39 notice'
    trademarks = Path('src/owner-icons/TRADEMARKS.md').read_text().split('\n\n', 1)[1].strip()
    assert trademarks in sections['== LobeHub Icons (MIT)'], f'{NOTICES} is missing the provider trademark notice'
    openai_mark = (DIST / browser / 'owner-icons/openai.svg').read_bytes()
    assert f'SHA-256 {sha256(openai_mark).hexdigest()}.' in trademarks, 'The OpenAI mark differs from the trademark notice'
    assert 'IBM' in notices and 'granite-embedding-97m-multilingual-r2' in notices


def check_source_archive():
    # The AMO source ZIP is git-archived from a commit, so it carries the checked-in copy of the notices.
    assert Path(NOTICES).read_bytes() == (DIST / 'firefox' / NOTICES).read_bytes(), f'Run npm run package to refresh extension/{NOTICES}'
    script = Path('tools/amo-source.sh').read_text()
    for name in (f'extension/{NOTICES}', 'LICENSE', 'LICENSE-APACHE', 'extension/assets', 'site/public/fonts/OFL.txt',
                 'site/src/assets/fonts/inter-latin-variable.woff2', 'wallet/docs/LICENSE-BIP39.txt',
                 'wallet/picker/LICENSE-ONNXRUNTIME', *TOUR_FILES):
        assert name in script, f'amo-source.sh does not include {name}'
    path = DIST / 'store' / f'bleib-{VERSION}-firefox-source.zip'
    if path.exists():
        with ZipFile(path) as archive:
            for name in (f'extension/{NOTICES}', 'LICENSE', 'LICENSE-APACHE', 'extension/assets/fonts/OFL.txt',
                         'extension/assets/LICENSE-argon2-reference', 'extension/src/owner-icons/LICENSE.txt',
                         'extension/src/owner-icons/TRADEMARKS.md',
                         'site/src/assets/fonts/inter-latin-variable.woff2', 'wallet/tools/bundled-licences.mjs',
                         'wallet/docs/LICENSE-BIP39.txt', 'wallet/picker/LICENSE-ONNXRUNTIME', *TOUR_FILES):
                assert name in archive.namelist(), f'{path} is missing {name}'
        print(f'Checked source archive: {path}')


# Promises the site and listings make that the package itself can prove (see reviews/promises.md).
NETWORK = re.compile(rb'sendBeacon|WebSocket|XMLHttpRequest|importScripts|new Function\(|[^\w.$]eval\(|EventSource')
JUSTIFIED = (Path('CHROMEWEBSTORE.md'), Path('store/edge/EDGE-SUBMISSION.md'))
# There is no desktop app and no Touch ID unlock, so the store package never names them (promise audit P49).
DESKTOP_ONLY = re.compile(rb'desktop[ -]app|Touch ID|bleib-App', re.I)


def check_promises(browser, archive, manifest):
    chrome = browser == 'chrome'
    assert manifest['options_ui'] == {'page': 'options.html', 'open_in_tab': True}
    assert manifest['permissions'] == ['storage', 'scripting', 'unlimitedStorage', 'downloads', 'idle', 'contextMenus', 'alarms'] + (['offscreen'] if chrome else [])
    modes = json.loads(Path('src/import-reply-modes.json').read_text(encoding='utf-8'))
    optional = ['nativeMessaging']
    if chrome and False in modes.values():
        optional.append('clipboardRead')
    assert manifest['optional_permissions'] == optional
    assert manifest['incognito'] == 'not_allowed'
    assert manifest['commands']['add-details']['suggested_key'] == {'default': 'Alt+Shift+U'}
    assert manifest['commands']['lock']['suggested_key'] == {'default': 'Alt+Shift+L'}
    # Chrome ignores suggested keys past the fourth.
    assert sum('suggested_key' in command for command in manifest['commands'].values()) <= 4
    policy = manifest['content_security_policy']['extension_pages']
    assert "connect-src 'self';" in policy and "script-src 'self' 'wasm-unsafe-eval';" in policy, policy
    # Only bleib's private ask is web-accessible, only to the AIs' pages (per-session address in Chrome), and only they
    # may frame bleib's pages (founder, 30 Nov: the private ask is drawn where the AI's page can't read it).
    sites = ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*']
    assert manifest['web_accessible_resources'] == [{'resources': ['private-ask.html'], 'matches': sites,
                                                     **({'use_dynamic_url': True} if chrome else {})}], manifest['web_accessible_resources']
    assert policy.endswith('; frame-ancestors https://chatgpt.com https://claude.ai https://gemini.google.com'), policy
    if chrome:
        assert json.loads(archive.read('picker/granite/operating.json'))['operating']['floors'] == [0.82, 0.94]
        for suffix, digest in [('mjs', '30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3'),
                               ('wasm', '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d')]:
            assert sha256(archive.read('picker/granite/ort-wasm-simd-threaded.' + suffix)).hexdigest() == digest
    else:
        assert not any(name.startswith('picker/granite/') or name.endswith('.onnx') for name in archive.namelist()), 'Firefox ships no model'
    if not chrome:
        assert 'gecko_android' not in manifest['browser_specific_settings']
    for name in archive.namelist():
        if name.endswith(('.js', '.html', '.json', '.css')):
            found = DESKTOP_ONLY.search(archive.read(name))
            assert not found, f'{name} promises desktop-only {found.group().decode()!r}'
        if name.endswith('.js'):
            code = archive.read(name)
            assert not NETWORK.search(code), f'{name} can reach the network or load remote code'
            # The packaged ONNX runtime uses URL-based fetch in a worker without Chrome APIs.
            # Pin the complete worker, including those calls, in addition to the extension-only CSP.
            if name == 'picker-worker.js':
                assert sha256(code).hexdigest() == 'f27c95756a4eaa69344b651a6a376054fc61672a7139a818e7562451343ff37e'
                continue
            assert code.count(b'fetch(') == code.count(b'fetch(chrome.runtime.getURL('), f'{name} fetches something outside the package'
    if chrome:
        optional_hosts = manifest.get('optional_host_permissions', [])
        entries = manifest['permissions'] + manifest['optional_permissions'] + manifest['host_permissions'] + optional_hosts
        optional = set(manifest['optional_permissions'] + optional_hosts)
        for document in JUSTIFIED:
            text = document.read_text()
            for entry in entries:
                row = re.search(rf'^\| `{re.escape(entry)}`( \(optional\))? \|', text, re.M)
                assert row, f'{document} does not justify {entry}'
                assert bool(row.group(1)) == (entry in optional), f'{document} marks {entry} wrongly as required or optional'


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
            assert archive.read('LICENSE-BIP39.txt') == BIP39.read_bytes(), f'{path} has an incomplete BIP-39 licence'
            check_notices(browser, archive.read(NOTICES).decode())
            for name in expected:
                assert archive.read(name) == release_file(browser, label, name), name
                if name.endswith('.js'):
                    assert not re.search(rb'bleibFixtureOwner|bleibPreviewOwner|http://127\.0\.0\.1|http://localhost:4400', archive.read(name)), name
            manifest = json.loads(archive.read('manifest.json'))
            assert manifest['version'] == VERSION
            check_promises(browser, archive, manifest)
            assert 'update_url' not in manifest
            for field in ('name', 'short_name', 'description'):
                assert 'chrome' not in manifest.get(field, '').casefold(), field
            for locale in ('en', 'de'):
                messages = json.loads(archive.read(f'_locales/{locale}/messages.json'))
                description = messages['extensionDescription']['message']
                assert 0 < len(description) <= 132
                assert 'chrome' not in description.casefold(), locale
            # 0.10.2: the three AI sites are granted at install (founder decisions 5 and 13); each can be paused in Settings.
            assert 'optional_host_permissions' not in manifest
            assert manifest['host_permissions'] == [
                'https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*', 'https://bleib.dev/*',
            ]
            assert ('key' in manifest) == (label in ('chrome-pilot', 'chrome-granite'))
            if label in ('chrome-pilot', 'chrome-granite'):
                public_key = Path('assets/chrome-pilot-key.txt').read_text().strip()
                assert manifest['key'] == public_key
            if browser == 'chrome':
                assert manifest['externally_connectable'] == {'matches': ['https://bleib.dev/*']}
                assert manifest['content_scripts'] == [{'matches': ['https://bleib.dev/key/*'],
                                                        'js': ['site-installation-marker.js'], 'run_at': 'document_start'}]
            if browser == 'firefox':
                assert 'content_scripts' not in manifest
                assert 'externally_connectable' not in manifest
                gecko = manifest['browser_specific_settings']['gecko']
                assert (gecko['id'], gecko['strict_min_version']) == ('bleib@bleib.dev', '140.0')
        print(f'Checked release contents: {path}')
    if not FIREFOX_ONLY:
        assert archive_path('edge-addons', '.zip').read_bytes() == archive_path('chrome-web-store', '.zip').read_bytes(), 'Edge and Chrome store archives differ'
    assert (DIST / 'store' / 'SHA256SUMS').read_text() == checksums(), 'Store SHA256SUMS does not match the release archives'
    check_source_archive()


if __name__ == '__main__':
    if '--check' not in sys.argv:
        create_archives()
    check_archives()
