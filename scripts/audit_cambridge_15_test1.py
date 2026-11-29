# ponytail: audits Cambridge 15 Test 1; upgrade to candidate generator when joint unordered scorer is implemented
import hashlib
import os
import zipfile

PDF_PATH = r'D:\IELTS\CAMBRIDGE IELTS\CAMBRIDGE 15\Cambridge IELTS 15.pdf'
ZIP_PATH = r'D:\IELTS\CAMBRIDGE IELTS\CAMBRIDGE 15\Audio cam 15.zip'

EXPECTED_PDF_SHA = 'a24469a4319bdff90088859b82850e2f986a88e2e3b13e6547db117a20783298'
EXPECTED_PDF_BYTES = 29236035
EXPECTED_ZIP_SHA = 'e744d9302176c4fb01b123f64a361e544d1e54203770823ae5b169a3667a21d6'
EXPECTED_ZIP_BYTES = 87545670

# Source integrity assertions
with open(PDF_PATH, 'rb') as f:
    pdf_bytes = f.read()
assert len(pdf_bytes) == EXPECTED_PDF_BYTES, f'PDF bytes: {len(pdf_bytes)} != {EXPECTED_PDF_BYTES}'
assert hashlib.sha256(pdf_bytes).hexdigest() == EXPECTED_PDF_SHA, 'PDF SHA mismatch'

with open(ZIP_PATH, 'rb') as f:
    zip_bytes = f.read()
assert len(zip_bytes) == EXPECTED_ZIP_BYTES, f'ZIP bytes: {len(zip_bytes)} != {EXPECTED_ZIP_BYTES}'
assert hashlib.sha256(zip_bytes).hexdigest() == EXPECTED_ZIP_SHA, 'ZIP SHA mismatch'

# Audio member assertions
with zipfile.ZipFile(ZIP_PATH, 'r') as zf:
    names = set(zf.namelist())
    for i in range(1, 5):
        assert f'ielts15_test1_audio{i}.m4a' in names, f'Missing audio section {i}'

# Order-free / joint answer blockers
ORDER_FREE_BLOCKERS = [
    {
        'skill': 'LISTENING',
        'questions': [29, 30],
        'promptLocator': 'book-page=14;pdf-page=16',
        'keyLocator': 'book-page=119;pdf-page=121',
        'keyText': '29&30 IN EITHER ORDER: B, D',
    },
    {
        'skill': 'READING',
        'questions': [23, 24],
        'promptLocator': 'book-page=23;pdf-page=25',
        'keyLocator': 'book-page=120;pdf-page=122',
        'keyText': '23&24 IN EITHER ORDER: C, D',
    },
    {
        'skill': 'READING',
        'questions': [25, 26],
        'promptLocator': 'book-page=23;pdf-page=25',
        'keyLocator': 'book-page=120;pdf-page=122',
        'keyText': '25&26 IN EITHER ORDER: A, E',
    },
]

assert len(ORDER_FREE_BLOCKERS) == 3, 'Expected 3 order-free answer groups'

# Invariant: NO candidate created when order-free groups exist
CANDIDATE_DIR = r'contentorms\source-expansion-20261019-cambridge15-test1'
assert not os.path.exists(CANDIDATE_DIR), f'Forbidden candidate directory exists: {CANDIDATE_DIR}'

if __name__ == '__main__':
    print('AUDIT_VERIFIED: Cambridge 15 Test 1 blocked by order-free answer groups. No candidate generated.')
