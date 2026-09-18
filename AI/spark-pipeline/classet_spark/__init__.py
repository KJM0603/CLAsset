"""Classet GDELT Spark reduction pipeline."""

PARSER_VERSION = "gkg-v2.1-parser-v4-title-fallback"
FILTER_RULE_VERSION = "three-net-v5.3-domain-boundary"
# Theme-count baselines only depend on the scope decision.  Keep the old
# combined value above as an export/API compatibility alias.
SCOPE_RULE_VERSION = "korea-scope-v5.3-domain-boundary"
CANDIDATE_RULE_VERSION = "candidate-score-v1"
CLUSTER_VERSION = "conservative-title-day-v1"
# Ordering semantics of the GMS shortlist, independent of how candidateScore is
# computed.  "korea-date" ranks DIRECT_KOREA clusters ahead of pure global
# transmission, then by how many publishers covered the story; the previous
# "date" ordering used candidateScore alone.  The intake reader must understand
# the ordering, so it pins this prefix too and fails closed when it changes.
RANKING_RULE_VERSION = "korea-date"
RANKING_POLICY_VERSION = f"{RANKING_RULE_VERSION}-{CANDIDATE_RULE_VERSION}"
