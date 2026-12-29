"""Prepare pinned, test-only reader inputs. No project data leaves this process."""
from pathlib import Path
from urllib.request import urlopen
from io import BytesIO
from hashlib import sha256, sha512
import json
import tarfile
import base64

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / 'work' / 'interop'
CACHE.mkdir(parents=True, exist_ok=True)
LOCK = HERE / 'sources.json'
EXPECTED = json.loads(LOCK.read_text(encoding='utf8'))
found = {}


def read(url):
    with urlopen(url, timeout=60) as response:
        return response.read()


def stage(name, data):
    digest = sha256(data).hexdigest()
    if EXPECTED.get(name) != digest:
        raise ValueError(f'Unexpected input {name}')
    (CACHE / name).write_bytes(data)
    found[name] = digest


def cached(name):
    local = CACHE / name
    if local.is_file() and sha256(local.read_bytes()).hexdigest() == EXPECTED[name]:
        found[name] = EXPECTED[name]
        return True
    return False


for name in ['markup', 'visinfo', 'version', 'project', 'extensions', 'shared-types', 'documents']:
    filename = name + '.xsd'
    if cached(filename):
        continue
    stage(filename, read('https://raw.githubusercontent.com/buildingSMART/BCF-XML/release_3_0/Schemas/' + filename))
if not cached('xeokit-sdk.es.js'):
    url = 'https://registry.npmjs.org/@xeokit%2fxeokit-sdk/2.6.116'
    metadata = json.loads(read(url))['dist']
    archive = read(metadata['tarball'])
    if metadata['integrity'] != 'sha512-' + base64.b64encode(sha512(archive).digest()).decode():
        raise ValueError('Unexpected xeokit distribution')
    with tarfile.open(fileobj=BytesIO(archive), mode='r:gz') as tar:
        stage('xeokit-sdk.es.js', tar.extractfile('package/dist/xeokit-sdk.es.js').read())
if found != EXPECTED:
    raise ValueError('The local source inventory differs from its lock')
print('Checked', len(found), 'external test inputs')
