"""Fictional overlapping web decisions must retain the first Excel precondition."""
import importlib.util
import json
import tempfile
from pathlib import Path


spec = importlib.util.spec_from_file_location(
    'web_excel_sync', Path(__file__).with_name('sync-ask-web-decisions-to-excel.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

with tempfile.TemporaryDirectory() as temporary:
    module.DATA = Path(temporary)
    (module.DATA / 'ask-job-transfer-confirmations-2026.json').write_text('{}')
    (module.DATA / 'ask-location-transfer-confirmations-2026.json').write_text('{}')
    before = {'ctp': 'GraPARI', 'unit_id': 10, 'unit_name': 'Fictional A',
              'area': 'Area A', 'regional': 'Region A', 'business_model': 'Retail',
              'mitra_pengelola': 'Fictional Partner'}
    middle = {**before, 'unit_id': 11, 'unit_name': 'Fictional B'}
    after = {**middle, 'unit_id': 12, 'unit_name': 'Fictional C'}
    module.selected_rows = lambda niks: {('SYN-1', '2026-03'):
        {label.casefold(): module.value(field, before[field])
         for field, label in module.LOCATION.items()}}
    captured = []
    module.run_writer = lambda updates, key, records: captured.append((updates, key, records)) or {'files': 1}
    def history(identifier, stamp):
        return {'id': f'web-{identifier}', 'event_type': 'location', 'nik': 'SYN-1',
                'confirmed_at': stamp, 'payload': {'id': identifier, 'nik': 'SYN-1',
                'confirmation': {'month': '2026-03', 'decision': 'move',
                                 'confirmedBy': 'Fictional Reviewer', 'confirmedAt': stamp}}}
    data = {'history': [history('case-a', '2026-12-01T01:00:00Z'),
                        history('case-b', '2026-12-01T02:00:00Z')],
            'changes': [{'history_id': 'web-case-a', 'nik': 'SYN-1', 'month': '2026-03',
                         'before_fields': before, 'after_fields': middle},
                        {'history_id': 'web-case-b', 'nik': 'SYN-1', 'month': '2026-03',
                         'before_fields': middle, 'after_fields': after}]}
    result = module.sync(data)
    assert result['new_confirmations']['location'] == 2
    assert len(captured) == 1
    assert captured[0][0] == [{'nik': 'SYN-1', 'month': '2026-03', **after,
                                'expected': before}]
    assert len(captured[0][2]) == 2
    print('PASS: fictional overlapping web unit decisions preserve Excel precondition')
