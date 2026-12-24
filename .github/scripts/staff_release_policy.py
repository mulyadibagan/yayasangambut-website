"""Classify the whole production delta, never just the last commit."""
import base64
import re

CSS = re.compile(r'(?<![\w-])(gap|padding|margin|border-radius|font-size|line-height|row-gap|column-gap)(\s*:\s*)(\d+(?:\.\d+)?(?:px|rem|em)?(?: +\d+(?:\.\d+)?(?:px|rem|em)?){0,3})(?=\s*(?:!important)?[;}])')
CROP = re.compile(r'^(?:export )?function (?:datePanel|receiptNumberCrop|focusHandwriting|enlarge|margin|dateView|retryImage)\([^\n]*\)\s*\{\n.*?^\}', re.M | re.S)


def normalize(path, text):
    if path == 'staff/src/pjum-evidence.mjs':
        # Only image geometry constants, never OCR amounts, prompts or I/O.
        return CROP.sub(lambda m: re.sub(
            r'(?<![\w.])(?:0?\.\d+|[1-9]\d{1,3})(?![\w.])', '#', m[0]), text)
    if re.fullmatch(r'staff/finance-ui/[\w-]+\.(tsx|css)', path):
        return CSS.sub(lambda m: m[1] + m[2] + '#', text)
    return None


def route(get, old, new):
    diff = get('/compare/' + old + '...' + new + '?per_page=1')
    files = diff.get('files', [])
    if diff.get('status') != 'ahead' or not 0 < len(files) < 300:
        return 'review'
    targets = set()
    for f in files:
        path = f['filename']
        if f.get('status') != 'modified' or normalize(path, '') is None:
            return 'review'
        def read(ref):
            data = get('/contents/' + path + '?ref=' + ref)
            if data.get('encoding') != 'base64' or data.get('type') != 'file':
                raise ValueError('Unsupported release file')
            return base64.b64decode(data['content']).decode()
        before, after = read(old), read(new)
        if before == after or normalize(path, before) != normalize(path, after):
            return 'review'
        targets.add('ocr' if path.startswith('staff/src/') else 'ui')
    return 'both' if len(targets) == 2 else targets.pop()
