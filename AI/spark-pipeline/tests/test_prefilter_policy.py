"""Safety checks for staged candidate-detail gates (no Spark/GMS required)."""
import subprocess
import sys
from pathlib import Path

from classet_spark import candidate_policy as policy
from classet_spark.candidate_policy import classify_candidate
from classet_spark.prefilter_policy import economy_or_korea_watch, candidate_or_possible_burst, possible_burst


def classify(title, themes=(), domain="example.org"):
    return classify_candidate(title=title, url="https://example.org/a", themes=list(themes), v2_locations="", translation_info="", domain=domain)


def test_korean_non_economic_risk_is_preserved():
    signals = classify("South Korea martial law")
    assert not signals["explicitEconomySignal"]
    assert economy_or_korea_watch(signals)
    assert candidate_or_possible_burst(signals)


def test_irrelevant_korean_media_and_theme_only_are_removed():
    signals = classify("A football match ends", ("ECON_BANK",), "yna.co.kr")
    assert not economy_or_korea_watch(signals)
    assert not candidate_or_possible_burst(signals)


def test_possible_burst_without_existing_reason_is_preserved():
    signals = classify("United States economy growth", ("ECON_GROWTH",))
    assert not signals["candidateReasons"]
    assert possible_burst(signals)
    assert candidate_or_possible_burst(signals)


def test_reference_examples_are_preserved():
    for title in ("South Korea martial law", "United States interest rate cut", "Korea pandemic", "China semiconductor export", "Stock market growth"):
        for domain in ("example.org", "yna.co.kr"):
            for themes in ((), ("ECON_BANK",)):
                signals = classify(title, themes, domain)
                if signals["candidateReasons"] or possible_burst(signals):
                    assert economy_or_korea_watch(signals)
                    assert candidate_or_possible_burst(signals)


def test_watch_path_is_not_lost_by_blanket_retrospective_exclusion():
    signals = classify("South Korea martial law years ago")
    assert not signals["currentEventSignal"]
    assert "CONTEXT_WATCH" in signals["candidateReasons"]
    assert economy_or_korea_watch(signals)
    assert candidate_or_possible_burst(signals)


def test_non_candidate_economic_context_is_kept_by_conservative_gate():
    signals = classify("Stock market growth")
    assert not signals["candidateReasons"]
    assert economy_or_korea_watch(signals)
    assert not candidate_or_possible_burst(signals)


def test_necessary_gate_preserves_actual_policy_vocabulary():
    # Invoke the real classifier instead of copying its candidate formulas.
    # This is regression coverage, not an exhaustive proof of future rules.
    titles = {"A local event begins"}
    for term in policy.KOREA_TERMS:
        titles.update((f"{term} economy", f"{term} martial law"))
    for term in policy.ECONOMY_TERMS:
        titles.update((f"South Korea {term}", f"United States {term} interest rate"))
    for terms in policy.TRANSMISSION_TERMS.values():
        for term in terms:
            titles.update((f"South Korea {term}", f"United States economy {term}"))
    for term in policy.GLOBAL_IMPACT_TERMS:
        titles.add(f"{term} economy interest rate")
    for term in (*policy.RETROSPECTIVE_TERMS, *policy.NON_EVENT_TITLE_TERMS):
        titles.update((f"South Korea martial law {term}", f"South Korea economy {term}"))
    observed_reasons = set()
    observed_burst = False
    for title in sorted(titles):
        for domain in ("example.org", "yna.co.kr"):
            for themes in ((), ("ECON_BANK",)):
                signals = classify(title, themes, domain)
                observed_reasons.update(signals["candidateReasons"])
                observed_burst |= possible_burst(signals)
                if signals["isCandidate"] or possible_burst(signals):
                    assert economy_or_korea_watch(signals), (title, domain, themes, signals)
                    assert candidate_or_possible_burst(signals)
    assert {"DIRECT_KOREA", "GLOBAL_TRANSMISSION", "CONTEXT_WATCH"} <= observed_reasons
    assert observed_burst


def test_production_cli_does_not_import_experimental_gate():
    # Check the full import graph in a fresh interpreter, without starting Spark.
    completed = subprocess.run(
        [sys.executable, "-c", "import sys; import classet_spark.cli; "
         "assert 'classet_spark.prefilter_policy' not in sys.modules"],
        cwd=Path(__file__).resolve().parents[1], capture_output=True, text=True,
        timeout=30,
    )
    assert completed.returncode == 0, completed.stderr


def test_necessary_gate_preserves_actual_source_and_geo_contexts():
    # Include theme/location-only inputs so new policy paths cannot be hidden
    # by the economic vocabulary used in the positive title examples above.
    for domain in ("example.org", *policy.KOREAN_SOURCE_DOMAINS):
        for translation in ("", "srclc:kor;", "srclc:KOR;"):
            for locations in ("", "1#South Korea#KS#"):
                for title in ("A local event begins", "Economy growth", "Martial law begins"):
                    for themes in ([], ["ECON_BANK"]):
                        signals = policy.classify_candidate(
                            title=title, url=f"https://{domain}/a", themes=themes,
                            v2_locations=locations, translation_info=translation, domain=domain,
                        )
                        if signals["isCandidate"] or possible_burst(signals):
                            assert economy_or_korea_watch(signals), (title, domain, locations, signals)
