"""Refresh data/nssar.json from NS-SAR-ADC-Research. No network or models."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

OUTPUT = Path(__file__).resolve().parents[1] / "data" / "nssar.json"
FIELDS = ("id", "title", "authors", "year", "venue", "doi", "url", "volume",
          "issue", "pages", "scope", "architecture", "reading", "contribution")
SHORT_NAMES = {
    "IEEE Journal of Solid-State Circuits": "JSSC",
    "IEEE Open Journal of the Solid-State Circuits Society": "OJ-SSCS",
    "IEEE Solid-State Circuits Letters": "SSCL",
    "IEEE Transactions on Circuits and Systems I: Regular Papers": "TCAS-I",
    "IEEE Transactions on Circuits and Systems II: Express Briefs": "TCAS-II",
    "IEEE Transactions on Circuits and Systems II: Analog and Digital Signal Processing": "TCAS-II",
    "IEEE Transactions on Very Large Scale Integration (VLSI) Systems": "TVLSI",
    "IEEE Transactions on Biomedical Circuits and Systems": "TBioCAS",
    "IEEE Transactions on Instrumentation and Measurement": "TIM",
    "IEEE Transactions on Signal Processing": "TSP",
    "IEICE Electronics Express": "ELEX",
    "Electronics Letters": "Electron. Lett.",
    "Journal of Low Power Electronics and Applications": "JLPEA",
    "IDEC Journal of Integrated Circuits and Systems": "JICAS",
}
KINDS = {"journal-article": "期刊", "proceedings-article": "会议", "book-chapter": "书章",
         "master-thesis": "硕士论文", "doctoral-thesis": "博士论文"}


def short_name(name, kind):
    if kind != "会议":
        return SHORT_NAMES.get(name, name)
    if "International Solid-State Circuits Conference" in name:
        return "ISSCC"
    if "Symposium on VLSI" in name:
        return "VLSI"
    if name.startswith("ESSCIRC"):
        return "ESSCIRC"
    suffix = re.search(r"\(([^()]+)\)$", name)
    return suffix[1] if suffix else name


def display_title(title):
    # Retain the original TeX for BibTeX export.
    for src, dst in (
        (r"$\Delta\Sigma$", "ΔΣ"), (r"3 $" r"{ }^{\text{rd}}$", "3rd"),
        (r"$\mathrm{M}_{\text{DR}}$", "MDR"), (r"$\text{5.8G} {\Omega}$", "5.8 GΩ"),
        (r"$1.85\mathrm{V}_{\text{PP}}$", "1.85 Vpp"),
    ):
        title = title.replace(src, dst)
    return title


def public_link(url):
    if not url or re.search(r"[\x00-\x20\\]", url):
        return False
    parsed = urlsplit(url)
    return (parsed.scheme == "https" and parsed.hostname and "." in parsed.hostname
            and not parsed.username and not parsed.password
            and parsed.query in ("", "sequence=1"))


def build(source):
    papers = source / "06_Performance_Database" / "JSON" / "papers.json"
    bib_dir = source / "01_Literature" / "BibTeX" / "entries"
    docs = json.loads(papers.read_text(encoding="utf-8-sig"))
    result, seen, dois, titles = [], set(), set(), set()
    for doc in sorted(docs, key=lambda d: d["id"]):
        pid, doi = doc["id"], (doc["doi"] or "").strip().lower()
        key = (doc["year"], doc["venue"].casefold(), doc["title"].casefold())
        if (not re.fullmatch(r"P\d{4,}", pid) or pid in seen or key in titles
                or (doi and (doi in dois or not re.fullmatch(r"10\.\d{4,9}/\S+", doi)))):
            raise ValueError(f"Review duplicate or malformed entry {pid}: {doi}")
        if not all(doc[k] for k in ("title", "authors", "year", "venue", "reading", "scope")):
            raise ValueError(f"Incomplete entry: {pid}")
        if not public_link(doc["url"]):
            raise ValueError(f"Check source URL: {pid}")
        seen.add(pid)
        titles.add(key)
        if doi:
            dois.add(doi)
        row = {k: doc[k] for k in FIELDS}
        row["title"] = display_title(row["title"])
        row["kind"] = KINDS[doc["publication_type"]]
        row["short"] = short_name(doc["venue"], row["kind"])
        row["tags"] = [s.strip() for s in (doc["techniques"] or "").split("·") if s.strip()]
        # Index consulted copies only. Automatically harvested links are not evidence of access.
        url = doc.get("pdf_url")
        row["copy"] = url if (doc["pdf_status"] in {"本地全文", "远程全文", "远程选读"}
                              and public_link(url) and url != row["url"]) else None
        bib = (bib_dir / f"{pid}.bib").read_text(encoding="utf-8-sig").strip()
        if (not re.match(r"^@[a-z]+\{" + pid + ",", bib) or f"year = {{{doc['year']}}}" not in bib
                or (doi and f"doi = {{{doi}}}" not in bib.lower()) or doc["url"] not in bib
                or re.search(r"(?im)^\s*(file|abstract|note|attachment)\s*=", bib)):
            raise ValueError(f"Check BibTeX source: {pid}")
        row["bib"] = bib
        result.append(row)
    if not result:
        raise ValueError("The source is empty")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Path to NS-SAR-ADC-Research")
    parser.add_argument("--check", action="store_true", help="Validate without writing")
    args = parser.parse_args()
    rows = build(args.source)
    payload = "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":"))
                                 for r in rows) + "\n]\n"
    if re.search(r"(?i)(?:file://|\b[a-z]:[\\/]|/users/|/home/|[?&](?:token|signature|key)=)", payload):
        raise ValueError("Review local paths or non-public links")
    if OUTPUT.exists():
        old = json.loads(OUTPUT.read_text(encoding="utf-8"))
        new = {item["id"]: item for item in rows}
        for prev in old:
            current = new.get(prev["id"])
            if not current or (prev["doi"] or prev["url"]) != (current["doi"] or current["url"]):
                raise ValueError(f"Source deleted or reassigned an existing ID: {prev['id']}")
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != payload.encode("utf-8"):
            raise SystemExit("data/nssar.json is out of date")
    else:
        temp = OUTPUT.with_suffix(".json.tmp")
        temp.write_bytes(payload.encode("utf-8"))
        temp.replace(OUTPUT)
    print(f"{len(rows)} publications, {sum(bool(d['doi']) for d in rows)} DOIs, "
          f"{sum(bool(d['contribution']) for d in rows)} notes, "
          f"{sum(bool(d['copy']) for d in rows)} reading links")


if __name__ == "__main__":
    main()
