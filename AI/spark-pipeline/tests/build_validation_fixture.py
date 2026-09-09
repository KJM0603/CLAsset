"""Create a tiny, explicitly synthetic GKG fixture for a full CLI smoke run."""

from __future__ import annotations

import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def gkg_row(timestamp: str, domain: str, url: str, title: str, *, themes: str = "", locations: str = "", translation: str = "") -> str:
    fields = [""] * 27
    fields[0] = f"{timestamp}-1"
    fields[1] = timestamp
    fields[2] = "1"
    fields[3] = domain
    fields[4] = url
    fields[8] = themes
    fields[10] = locations
    fields[15] = "-2.5,0,0,0,0,0,0"
    fields[25] = translation
    fields[26] = f"<PAGE_TITLE>{title}</PAGE_TITLE>"
    return "\t".join(fields)


CASES = [
    (
        "20241104000000", "example.com", "https://example.com/fed-rates",
        "Federal Reserve interest rate outlook moves global bond markets",
        "ECON_INTEREST_RATES,1", "", "",
    ),
    (
        "20241111000000", "yonhapnews.co.kr", "https://yonhapnews.co.kr/chips",
        "South Korea semiconductor exports rise on chip demand",
        "ECON_EXPORT,1", "1#Seoul#KS#KS11#37.5#127.0#-", "",
    ),
    (
        "20241125000000", "reuters.com", "https://reuters.com/iran-oil",
        "Iran war risk threatens crude oil price and global shipping",
        "ECON_ENERGY,1;ARMEDCONFLICT,3", "", "",
    ),
    (
        "20241203000000", "reuters.com", "https://reuters.com/korea-martial-law",
        "South Korea stocks and won fall after martial law declaration",
        "ECON_STOCKMARKET,1;POLITICAL_TURMOIL,2", "1#Seoul#KS#KS11#37.5#127.0#-", "",
    ),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for timestamp, domain, url, title, themes, locations, translation in CASES:
        archive = args.output / f"{timestamp}.gkg.csv.zip"
        rows = [
            gkg_row(timestamp, domain, url, title, themes=themes, locations=locations, translation=translation),
            gkg_row(timestamp, "sports.example", f"https://sports.example/{timestamp}", "Local football club wins championship"),
        ]
        with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
            bundle.writestr(f"{timestamp}.gkg.csv", "\n".join(rows) + "\n")


if __name__ == "__main__":
    main()
