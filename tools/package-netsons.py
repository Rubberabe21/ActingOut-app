"""Build the public and private Netsons ZIPs from the current Arcade source."""

import argparse
from pathlib import Path
from stat import S_IFREG
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_FILES = ('.htaccess', 'index.html', 'manifest.json', 'sw.js')
PUBLIC_DIRECTORIES = ('api', 'assets', 'games', 'hub', 'landing', 'shared')
HISTORICAL_SDK = Path('shared/js/supabase-client.js')
NODE_ROOT = Path('server/realtime')
NODE_FILES = tuple(NODE_ROOT / name for name in ('server.js', 'relay.js', 'package.json', 'package-lock.json'))
PRIVATE_FILES = (
    'server/NETSONS.md',
    'server/database/arcade.sql',
    'server/realtime/README.md',
    'server/realtime/test/protocol.test.js',
    'tools/arcade-netsons.example.php',
    'tools/netsons-preflight.php',
)


def public_files():
    yield from map(Path, PUBLIC_FILES)
    for directory in PUBLIC_DIRECTORIES:
        for path in sorted((ROOT / directory).rglob('*')):
            relative = path.relative_to(ROOT)
            if any(part.startswith('.') for part in relative.parts) or relative == HISTORICAL_SDK:
                continue
            if path.is_file() and not path.is_symlink():
                yield relative


def write_zip(path, files, archive_root=Path('.')):
    temporary = path.with_suffix('.tmp')
    try:
        with ZipFile(temporary, 'w', compression=ZIP_DEFLATED, compresslevel=3) as archive:
            for entry in files:
                source = ROOT / entry
                info = ZipInfo.from_file(source, entry.relative_to(archive_root).as_posix())
                info.external_attr = (S_IFREG | 0o644) << 16
                archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=3)
        with ZipFile(temporary) as archive:
            damaged = archive.testzip()
            if damaged:
                raise OSError(f'Invalid ZIP entry: {damaged}')
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    destination = parser.parse_args().destination
    destination.mkdir(parents=True, exist_ok=True)
    write_zip(destination / 'Acting-Arcade-Netsons-Public.zip', public_files())
    write_zip(destination / 'Acting-Arcade-Netsons-Server.zip', (*map(Path, PRIVATE_FILES), *NODE_FILES))
    write_zip(destination / 'Acting-Arcade-Netsons-Node.zip', NODE_FILES, NODE_ROOT)


if __name__ == '__main__':
    main()
