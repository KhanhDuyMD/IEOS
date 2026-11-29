import hashlib
import json
import re
from pathlib import Path
from jsonschema import Draft202012Validator
from validate_derived_content import validate_lesson

ROOT = Path(__file__).resolve().parents[1]


def main():
    catalog = json.loads((ROOT / 'content/source_catalog.json').read_text(encoding='utf-8'))
    sources = {source['sourceId']: source for source in catalog['files']}
    schema = Draft202012Validator(json.loads((ROOT / 'content/schema/derived-lesson.schema.json').read_text(encoding='utf-8')))
    files = sorted((ROOT / 'content/derived/roadmap-5-7').glob('*.json'))
    lessons = [json.loads(path.read_text(encoding='utf-8')) for path in files]
    errors, report, hashes, combinations, orders = [], [], {}, set(), set()
    if len(lessons) != 18:
        errors.append(f'Expected 18 modules, found {len(lessons)}')
    for lesson in lessons:
        label = lesson.get('id', 'missing-id')
        serialized = json.dumps(lesson, ensure_ascii=False)
        if '\ufffd' in serialized or re.search(r'\w\?\w', serialized):
            errors.append(f'{label}: corrupted text encoding')
        errors += [f'{label}: {error.message}' for error in schema.iter_errors(lesson)]
        errors += validate_lesson(lesson, label, sources, {}, catalog.get('roots', {}), ROOT)
        roadmap = lesson.get('roadmap', {})
        stage, skill = roadmap.get('stage'), lesson.get('skills', [''])[0]
        if label != f'roadmap-s{stage}-{skill.lower()}':
            errors.append(f'{label}: lesson ID must match its stage and skill')
        combination = (stage, skill)
        if combination in combinations:
            errors.append(f'{label}: duplicate stage/skill')
        combinations.add(combination)
        orders.add(roadmap.get('order'))
        if {1: (5, 5.5), 2: (5.5, 6.5), 3: (6.5, 7)}.get(stage) != (roadmap.get('fromBand'), roadmap.get('toBand')):
            errors.append(f'{label}: invalid band progression')
        prerequisites = roadmap.get('prerequisites', [])
        required = None if stage == 1 else f'roadmap-s{stage - 1}-{skill.lower()}'
        if (stage == 1 and prerequisites) or (required and required not in prerequisites) or any(not re.fullmatch(r'roadmap-s[123]-(listening|reading|writing|speaking|grammar|vocabulary)', item) or int(item[9]) >= stage for item in prerequisites):
            errors.append(f'{label}: prerequisites must include the previous skill stage and reference earlier stages')
        if lesson.get('practiceOnly') is not True:
            errors.append(f'{label}: must remain Practice-only')
        concepts = lesson.get('concepts', [])
        if len(concepts) < 3 or any(len(item.get('explanation', '').split()) < 100 or len(item.get('examples', [])) < 2 for item in concepts):
            errors.append(f'{label}: needs three substantial concepts and two worked examples each')
        if {step.get('type') for step in lesson.get('steps', [])} != {'recall', 'teach', 'guided', 'independent', 'review'}:
            errors.append(f'{label}: missing five-step study sequence')
        if sum(step.get('minutes', 0) for step in lesson.get('steps', [])) != roadmap.get('minutes'):
            errors.append(f'{label}: step duration does not match module estimate')
        exercises = lesson.get('exercises', [])
        if len(exercises) != 5 or len({item.get('id') for item in exercises}) != 5:
            errors.append(f'{label}: expected five unique exercises')
        for item in exercises:
            options = item.get('options', [])
            if item.get('type') != 'mcq' or len(options) != 4 or len(set(options)) != 4 or item.get('answer') not in options:
                errors.append(f'{label}: {item.get("id")}: invalid full-text MCQ key/options')
        for source_id in lesson.get('provenance', {}).get('sourceIds', []):
            source = sources.get(source_id)
            if not source:
                errors.append(f'{label}: unknown source {source_id}')
                continue
            if source_id not in hashes:
                hashes[source_id] = hashlib.sha256(Path(source['absolutePath']).read_bytes()).hexdigest()
            if hashes[source_id] != source.get('sha256'):
                errors.append(f'{label}: raw source hash mismatch {source_id}')
            if not any(source_id in locator and hashes[source_id] in locator for locator in lesson['provenance'].get('locators', [])):
                errors.append(f'{label}: missing hash-bound locator {source_id}')
        for locator in lesson.get('provenance', {}).get('locators', []):
            locator_sources = {source_id for source_id in lesson['provenance']['sourceIds'] if source_id in locator}
            if len(locator_sources) != 1:
                errors.append(f'{label}: each locator must identify exactly one source')
                continue
            source_id = next(iter(locator_sources))
            locator_hashes = re.findall(r'(?:^|;)sha256=([0-9a-f]{64})(?=;|$)', locator)
            if locator_hashes != [sources[source_id]['sha256']]:
                errors.append(f'{label}: locator must contain exactly the catalog SHA-256')
            span = re.search(r'fulltext-char=(\d+)-(\d+)', locator)
            fulltext_path = ROOT / 'data/content/fulltext' / f'{source_id}.txt'
            if not span or not fulltext_path.exists():
                errors.append(f'{label}: missing inspectable fulltext locator')
            else:
                start, end = map(int, span.groups())
                if not 0 <= start < end <= len(fulltext_path.read_text(encoding='utf-8')):
                    errors.append(f'{label}: fulltext locator outside extracted source')
        report.append({'id': label, 'stage': stage, 'skill': skill, 'exercises': len(exercises)})
    if orders != set(range(1, 19)):
        errors.append('Module order must cover 1–18 exactly')
    print(json.dumps({'modules': report, 'verifiedSources': len(hashes), 'errors': errors, 'passed': not errors}, ensure_ascii=False, indent=2))
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
