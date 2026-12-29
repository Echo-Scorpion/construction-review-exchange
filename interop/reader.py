"""Validate actual BCF XML files and exercise an independent Python reader."""
import json
import sys
import hashlib
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / 'work' / 'interop'
if (DIR.parent / 'interop-py').is_dir():
    sys.path.insert(0, str(DIR.parent / 'interop-py'))
from lxml import etree
from bcf import bcfxml

CASES = ['mixed', 'equivalent', 'relocated', 'orthographic', 'all']
SCHEMAS = {'bcf.version': 'version', 'project.bcfp': 'project', 'extensions.xml': 'extensions',
           'markup.bcf': 'markup', 'documents.xml': 'documents', '.bcfv': 'visinfo'}
parser = etree.XMLParser(no_network=True, load_dtd=False, resolve_entities=False)
validators = {k: etree.XMLSchema(etree.parse(str(DIR / f'{v}.xsd'), parser)) for k, v in SCHEMAS.items()}


def validate(path):
    errors, checked = [], 0
    with ZipFile(path) as z:
        assert z.testzip() is None, 'Failed ZIP check'
        for filename in z.namelist():
            key = '.bcfv' if filename.endswith('.bcfv') else filename.split('/')[-1]
            if key not in validators:
                continue
            checked += 1
            root = etree.fromstring(z.read(filename), parser)
            schema = validators[key]
            if not schema.validate(root):
                errors.append({'file': filename, 'error': str(schema.error_log.last_error.message)})
    return {'count': checked, 'errors': errors}


def vector(p):
    return [p.x, p.y, p.z]


def inspect(archive):
    observations = {}
    for topic_id, handler in archive.topics.items():
        viewpoints = []
        for v in handler.viewpoints.values():
            vi = v.visualization_info
            cam = vi.perspective_camera or vi.orthogonal_camera
            segments = vi.lines.line if vi.lines else []
            viewpoints.append({
                'guid': vi.guid, 'eye': vector(cam.camera_view_point), 'up': vector(cam.camera_up_vector),
                'direction': vector(cam.camera_direction), 'fov': getattr(cam, 'field_of_view', None),
                'scale': getattr(cam, 'view_to_world_scale', None), 'aspect': cam.aspect_ratio,
                'lines': [[vector(line.start_point), vector(line.end_point)] for line in segments],
                'snapshot': hashlib.sha256(v.snapshot).hexdigest() if v.snapshot else None,
            })
        refs = handler.header.files.file if handler.header and handler.header.files else []
        observations[topic_id] = {
            'title': handler.topic.title,
            'description': handler.topic.description,
            'labels': sorted(handler.topic.labels.label) if handler.topic.labels else [],
            'referenceLinks': sorted(handler.topic.reference_links.reference_link) if handler.topic.reference_links else [],
            'reference': refs[0].reference if refs else None,
            'comments': [{'guid': c.guid, 'text': c.comment, 'author': c.author,
                          'viewpoint': c.viewpoint.guid if c.viewpoint else None} for c in handler.comments],
            'views': viewpoints,
        }
    return observations


def check_case(case):
    src = DIR / f'{case}.bcf'
    dest = DIR / f'{case}.reader.bcf'
    report = json.loads((DIR / f'{case}.json').read_text(encoding='utf8'))
    source = validate(src)
    assert not source['errors'], (case, source['errors'])
    with bcfxml.load(src) as archive:
        assert archive.project.project_id == report['project']
        actual = inspect(archive)
        assert len(actual) == len(report['topics'])
        for expected in report['expected']['topics']:
            topic = actual[expected['guid']]
            for key in ('reference', 'referenceLinks', 'title', 'description', 'labels'):
                assert topic[key] == expected[key], (case, key)
            binding = next(t['binding'] for t in report['topics'] if t['guid'] == expected['guid'])
            assert topic['referenceLinks'] == ['urn:review:original:sha256:' + binding]
            for field in ('comments', 'views'):
                assert len(topic[field]) == len(expected[field])
                for row in topic[field]:
                    original = next(r for r in expected[field] if r['guid'] == row['guid'])
                    for key, value in row.items():
                        assert original[key] == value, (case, key, original[key], value)
        archive.save(dest)
    returned = validate(dest)
    with bcfxml.load(dest) as reopened:
        assert actual == inspect(reopened), case
    count = sum(len(t['views']) for t in actual.values())
    print(f'{case} · {source["count"]} XML files · {len(actual)} topics · {count} saved views')
    return {'source': source, 'returned': returned, 'topics': actual}


def main():
    if not __debug__:
        raise RuntimeError('Run this verifier with assertions enabled')
    if '--viewers' in sys.argv:
        result = {}
        for path in sorted(DIR.glob('run-*.thatopen.bcf')):
            with bcfxml.load(path) as archive:
                data = inspect(archive)
            result[path.name] = {'validation': validate(path), 'topics': data}
        assert result, 'No receiving-viewer files'
        out = 'viewer-reader.json'
    else:
        result = {case: check_case(case) for case in CASES}
        shared = result['equivalent']['topics']
        for key, topic in shared.items():
            original = result['mixed']['topics'][key]
            # The shelf has a different recorded unit but the same physical
            # mark, camera and text. The door is the identical original.
            assert (original['referenceLinks'] != topic['referenceLinks']) == ('Issue N1' in topic['labels'])
            assert {**original, 'referenceLinks': topic['referenceLinks']} == topic
        out = 'independent.json'
    (DIR / out).write_text(json.dumps(result, indent=2), encoding='utf8')


if __name__ == '__main__':
    main()
