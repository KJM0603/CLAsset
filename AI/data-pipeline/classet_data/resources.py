"""Read the single checked-in resource source in editable and wheel installs."""
from importlib.resources import files
from pathlib import Path


def news_resource(group: str, name: str):
    if group not in {"prompts", "schemas"}:
        raise ValueError("Unknown news resource group")
    import classet_news
    checkout = Path(classet_news.__file__).resolve().parents[1] / group / name
    if checkout.is_file():
        return checkout
    return files("classet_news").joinpath(group, name)


def static_resource(name: str):
    checkout = Path(__file__).resolve().parents[1] / "static" / name
    if checkout.is_file():
        return checkout
    return files("classet_data").joinpath("static", name)
