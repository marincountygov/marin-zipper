#!/usr/bin/env python3
"""Offline structural and accessibility-attribute checks for merged Marin Zipper HTML."""
from __future__ import annotations

from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "index.html").read_text(encoding="utf-8")


class _DomInspector(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: list[str] = []
        self.id_refs: list[tuple[str, str, str]] = []
        self.tabs: list[dict[str, str]] = []
        self.tabpanels: list[dict[str, str]] = []
        self.tablists: list[dict[str, str]] = []
        self.has_status = False

    def handle_starttag(self, tag: str, attrs) -> None:
        attr_map = {k: (v or "") for k, v in attrs}
        el_id = attr_map.get("id")
        if el_id:
            self.ids.append(el_id)
        if el_id == "app-status-message":
            self.has_status = True

        if "for" in attr_map and attr_map["for"]:
            self.id_refs.append((tag, "for", attr_map["for"]))
        for ref_attr in ("aria-controls", "aria-labelledby", "aria-describedby"):
            if ref_attr in attr_map and attr_map[ref_attr]:
                for token in attr_map[ref_attr].split():
                    self.id_refs.append((tag, ref_attr, token))

        role = attr_map.get("role")
        if role == "tablist":
            self.tablists.append(attr_map)
        elif role == "tab":
            self.tabs.append(attr_map)
        elif role == "tabpanel":
            self.tabpanels.append(attr_map)


class MergedHtmlTests(unittest.TestCase):
    def setUp(self) -> None:
        self.inspector = _DomInspector()
        self.inspector.feed(HTML)

    def test_all_element_ids_are_unique(self) -> None:
        counts = Counter(self.inspector.ids)
        duplicates = {k: v for k, v in counts.items() if v > 1}
        self.assertEqual(duplicates, {}, f"Duplicate HTML IDs found: {duplicates}")

    def test_all_id_references_resolve(self) -> None:
        known_ids = set(self.inspector.ids)
        missing = [
            f"<{tag} {attr}='{target}'>"
            for tag, attr, target in self.inspector.id_refs
            if target not in known_ids
        ]
        self.assertEqual(missing, [], f"Unresolved ID references: {missing}")

    def test_tablist_tabs_and_panels_are_wired(self) -> None:
        self.assertEqual(len(self.inspector.tablists), 1)
        self.assertEqual(len(self.inspector.tabs), 2)
        self.assertEqual(len(self.inspector.tabpanels), 2)

        selected = [t.get("aria-selected") for t in self.inspector.tabs]
        self.assertEqual(selected, ["true", "false"])

        panel_ids = [p.get("id") for p in self.inspector.tabpanels]
        self.assertEqual([t.get("aria-controls") for t in self.inspector.tabs], panel_ids)
        self.assertEqual(
            [p.get("aria-labelledby") for p in self.inspector.tabpanels],
            [t.get("id") for t in self.inspector.tabs],
        )
        self.assertNotIn("hidden", self.inspector.tabpanels[0])
        self.assertIn("hidden", self.inspector.tabpanels[1])

    def test_status_message_region_exists(self) -> None:
        self.assertTrue(self.inspector.has_status)


if __name__ == "__main__":
    unittest.main(verbosity=2)
