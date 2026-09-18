"""Classet GDELT Spark reduction pipeline."""

PARSER_VERSION = "gkg-v2.1-parser-v4-title-fallback"
FILTER_RULE_VERSION = "three-net-v5.3-domain-boundary"
# Theme-count baselines only depend on the scope decision.  Keep the old
# combined value above as an export/API compatibility alias.
SCOPE_RULE_VERSION = "korea-scope-v5.3-domain-boundary"
CANDIDATE_RULE_VERSION = "candidate-score-v1"
CLUSTER_VERSION = "conservative-title-day-v1"
RANKING_POLICY_VERSION = f"date-{CANDIDATE_RULE_VERSION}"
