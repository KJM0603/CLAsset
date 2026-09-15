"""Offline checks of experimental tool inputs and policy reuse."""
from hashlib import sha256
import json
from pathlib import Path

import pytest

from classet_spark import candidate_policy as policy
from classet_spark.prefilter_policy import economy_or_korea_watch
from tools.measure_gdelt_prefilter import classify
from tools.prefilter_samples import collect_samples, measurement_runtime


def test_sample_collection_is_sorted_and_deduplicates_identical_archives(tmp_path):
    first, second = tmp_path / "first", tmp_path / "second"
    first.mkdir()
    second.mkdir()
    (first / "b.zip").write_bytes(b"b")
    (first / "a.zip").write_bytes(b"a")
    (second / "a.zip").write_bytes(b"a")
    assert [path.name for path in collect_samples([first, second])] == ["a.zip", "b.zip"]
    (second / "a.zip").write_bytes(b"different")
    with pytest.raises(ValueError, match="SAMPLE_ARCHIVE_CONFLICT"):
        collect_samples([first, second])


def test_empty_sample_input_is_not_reported_as_success(tmp_path):
    with pytest.raises(ValueError, match="NO_SAMPLE_ARCHIVES"):
        collect_samples([tmp_path])
    with pytest.raises(ValueError, match="SAMPLE_DIRECTORY_NOT_FOUND"):
        collect_samples([tmp_path / "missing"])


def test_sample_manifest_requires_exact_inputs(tmp_path):
    folder = tmp_path / "raw"
    folder.mkdir()
    (folder / "a.zip").write_bytes(b"a")
    manifest = tmp_path / "manifest.json"
    manifest.write_text(json.dumps({"archives": [
        {"name": "a.zip", "sha256": sha256(b"a").hexdigest()},
    ]}), encoding="utf-8")
    assert collect_samples([folder], manifest) == [folder / "a.zip"]
    (folder / "extra.zip").write_bytes(b"extra")
    with pytest.raises(ValueError, match="SAMPLE_MANIFEST_MISMATCH"):
        collect_samples([folder], manifest)
    (folder / "extra.zip").unlink()
    (folder / "a.zip").write_bytes(b"changed")
    with pytest.raises(ValueError, match="SAMPLE_MANIFEST_MISMATCH"):
        collect_samples([folder], manifest)


def test_pinned_sample_manifest_has_24_unique_public_archives():
    manifest = Path(__file__).parent / "fixtures/prefilter-archives-20260915.json"
    data = json.loads(manifest.read_text(encoding="utf-8"))
    assert data["baseUrl"] == "https://data.gdeltproject.org/gdeltv2/"
    assert len(data["archives"]) == len({item["name"] for item in data["archives"]}) == 24
    assert all(len(item["sha256"]) == 64 for item in data["archives"])
    runtime = measurement_runtime()
    assert runtime["gzip_level"] == 6
    assert all(runtime[key] for key in ("python", "zlib_compile", "zlib_runtime"))


def test_broad_nets_use_classifier_scope(monkeypatch):
    fields = [""] * 27
    fields[3], fields[4] = "example.org", "https://example.org/a"
    fields[26] = "<PAGE_TITLE>A local event begins</PAGE_TITLE>"
    monkeypatch.setattr(policy, "korea_scope", lambda *_: "KOREAN_SOURCE")
    signals, gates = classify(fields)
    assert signals["koreaScope"] == "KOREAN_SOURCE"
    assert gates["original_four"]


def test_broad_economy_comparison_still_retains_hard_negative_titles():
    fields = [""] * 27
    fields[3], fields[4] = "example.org", "https://example.org/a"
    fields[26] = "<PAGE_TITLE>Economy awards</PAGE_TITLE>"
    signals, gates = classify(fields)
    assert signals["hardNegativeSignal"] and not signals["explicitEconomySignal"]
    assert not gates["original_four"]
    assert gates["plus_economy_text"]


@pytest.mark.parametrize("extras", [
    "<PAGE_TITLE>South Korea &#101;conomy</PAGE_TITLE>",
    "<PAGE_TITLE>South Korea <b>eco</b>nomy</PAGE_TITLE>",
    "<PAGE_TITLE>South Korea ｅｃｏｎｏｍｙ</PAGE_TITLE>",
    "<PAGE_TITLE>South Korea interest   rate</PAGE_TITLE>",
    "",  # Fall back to the readable URL slug.
])
def test_python_normalization_counterexamples_for_future_sql_comparison(extras):
    # These are Python-side fixtures, NOT evidence of SQL engine equivalence.
    fields = [""] * 27
    fields[3] = "example.org"
    fields[4] = "https://example.org/south-korea-economy.html"
    fields[26] = extras
    signals, _ = classify(fields)
    assert signals["isCandidate"] and signals["explicitEconomySignal"]
    assert economy_or_korea_watch(signals)
