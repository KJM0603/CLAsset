"""Upper-bound speed proxy: one combined alternation regex per vocabulary list."""
import json, re, sys, time
from pathlib import Path
from zipfile import ZipFile
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from classet_spark import candidate_policy as policy

def combined(terms):
    parts = sorted((re.escape(t.casefold()).replace(r"\ ", r"\s+") for t in terms), key=len, reverse=True)
    return re.compile(r"(?<![0-9a-z])(?:" + "|".join(parts) + r")(?![0-9a-z])")

ECON, KOREA, NEG, RETRO, GLOB = (combined(getattr(policy, n)) for n in ("ECONOMY_TERMS", "KOREA_TERMS", "NON_EVENT_TITLE_TERMS", "RETROSPECTIVE_TERMS", "GLOBAL_IMPACT_TERMS"))
CHANNELS = {name: combined(terms) for name, terms in policy.TRANSMISSION_TERMS.items()}
paths = sorted(Path(sys.argv[1]).glob("*.zip"))
t = time.perf_counter(); n = kept = 0
for path in paths:
    with ZipFile(path) as bundle:
        for name in bundle.namelist():
            with bundle.open(name) as handle:
                for raw in handle:
                    fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                    if len(fields) < 27:
                        continue
                    n += 1
                    title = policy.clean_title(fields[26]) or policy.title_from_url(fields[4])
                    text = (title.strip() or fields[4]).casefold()
                    themes = policy.parse_themes(fields[7], fields[8])
                    korean_source = policy.is_korean_source(fields[25], fields[3].casefold())
                    economy = (not NEG.search(text)) and bool(ECON.search(text))
                    korea = bool(KOREA.search(text))
                    channels = [c for c, rx in CHANNELS.items() if rx.search(text)]
                    watch = bool(set(channels) & policy.WATCH_CHANNELS)
                    _ = policy.is_economy_theme(themes); _ = GLOB.search(text); _ = RETRO.search(text)
                    kept += economy or (watch and (korea or korean_source))
sec = time.perf_counter() - t
print(json.dumps({"rows": n, "kept": kept, "seconds": round(sec, 1), "rows_per_s": round(n / sec)}))
