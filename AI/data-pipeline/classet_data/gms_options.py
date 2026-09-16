"""Shared CLI budget options for historical and integrated collection."""
from contextlib import contextmanager
from pathlib import Path
from classet_news.settings import DEFAULT_GMS_MODEL

from .gms_budget import PROMPT_CREDIT_PER_TOKEN, COMPLETION_CREDIT_PER_TOKEN
from .gms_campaign import campaign_budget


def add_gms_options(parser, *, require_campaign=True):
    parser.add_argument("--max-gms-calls", type=int, default=8)
    parser.add_argument("--max-prompt-tokens", type=int)
    parser.add_argument("--max-completion-tokens", type=int)
    parser.add_argument("--max-credits", type=float, default=200, help="실행별 추정 한도; GMS 실청구액 아님")
    parser.add_argument("--completion-cap", type=int, default=1500)
    parser.add_argument("--gms-reasoning-effort", choices=["minimal", "low", "medium", "high"])
    parser.add_argument("--prompt-credit-per-token", type=float, default=PROMPT_CREDIT_PER_TOKEN)
    parser.add_argument("--completion-credit-per-token", type=float, default=COMPLETION_CREDIT_PER_TOKEN)
    parser.add_argument("--gms-campaign-dir", type=Path, required=require_campaign, help="모든 백필 실행이 공유할 누적 원장")
    parser.add_argument("--gms-campaign-max-credits", type=float, default=200)
    parser.add_argument("--expected-gms-model", default=DEFAULT_GMS_MODEL)
    parser.add_argument("--gms-per-day-cap", "--per-day-cap", dest="gms_per_day_cap", type=int, default=2,
                        help="GMS 처리 후보의 일별 상한; --per-day-cap은 기존 명령 호환 별칭")
    parser.add_argument("--gms-story-cap", "--story-cap", dest="gms_story_cap", type=int, default=20,
                        help="GMS 처리 후보의 실행별 상한; --story-cap은 기존 명령 호환 별칭")
    parser.add_argument("--min-publishers", type=int, default=1)
    parser.add_argument("--min-articles", type=int, default=1)
    parser.add_argument("--gms-cache-dir", type=Path)


@contextmanager
def budget_from_args(args):
    if args.gms_campaign_dir is None:
        raise ValueError("GMS_CAMPAIGN_DIR_REQUIRED_FOR_EXTRACTION")
    with campaign_budget(args.gms_campaign_dir, campaign_max_credits=args.gms_campaign_max_credits,
                         max_calls=args.max_gms_calls, max_prompt_tokens=args.max_prompt_tokens,
                         max_completion_tokens=args.max_completion_tokens, max_estimated_credits=args.max_credits,
                         prompt_credit_per_token=args.prompt_credit_per_token,
                         completion_credit_per_token=args.completion_credit_per_token,
                         default_completion_cap=args.completion_cap) as budget:
        yield budget
