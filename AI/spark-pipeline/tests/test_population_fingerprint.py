import importlib.util
from pathlib import Path

import pytest


spec = importlib.util.spec_from_file_location('population_dump', Path(__file__).parents[1] / 'tools/dump_population_theme_counts.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
fingerprint = module.fingerprint


def row(**updates):
    return dict(eventDate='2024-12-03', stream='ENGLISH', theme='ECON_TAX', koreaScope='GLOBAL', uniqueUrlCount=2, publisherCount=1, avgTone=-0.5, **updates)


def test_order_independent_and_counts_detect_change():
    a, b = row(), {**row(), 'theme': 'ECON_RATE'}
    assert fingerprint([a, b]) == fingerprint([b, a])
    assert fingerprint([a])['countsSha256'] != fingerprint([{**a, 'uniqueUrlCount': 3}])['countsSha256']


def test_tone_separate_from_counts():
    a = row()
    b = {**a, 'avgTone': 0.5}
    assert fingerprint([a])['countsSha256'] == fingerprint([b])['countsSha256']
    assert fingerprint([a])['countsAndQuantizedToneSha256'] != fingerprint([b])['countsAndQuantizedToneSha256']


@pytest.mark.parametrize('updates', [{'theme': 'A~B'}, {'uniqueUrlCount': True}, {'avgTone': float('nan')}])
def test_reject_invalid_values(updates):
    with pytest.raises(ValueError):
        fingerprint([{**row(), **updates}])


def test_duplicate_key_rejected():
    with pytest.raises(ValueError):
        fingerprint([row(), row()])
