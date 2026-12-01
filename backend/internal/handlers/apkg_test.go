package handlers

import (
	"archive/zip"
	"bytes"
	"database/sql"
	"os"
	"path/filepath"
	"sapling/internal/models"
	"strings"
	"testing"
	"time"
)

func TestBuildAnkiPackageProducesValidZipAndSQLite(t *testing.T) {
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	items := []models.VocabItem{
		{
			ID:           "note-1",
			VideoID:      "ZjxhGCbznis",
			VideoTitle:   "Utrecht Walk",
			Dialect:      "nl",
			Level:        "A1",
			Term:         "gezellig",
			Translation:  "cozy",
			Context:      "Het was heel gezellig.",
			TimestampSec: 74,
		},
		{
			ID:           "note-2",
			VideoID:      "aU-BqBL7tZs",
			VideoTitle:   "Flemish Cafe",
			Dialect:      "fl",
			Level:        "A2",
			Term:         "amai",
			Translation:  "wow",
			TimestampSec: 15,
		},
	}

	pkgBytes, err := BuildAnkiPackage("Sapling", items, now)
	if err != nil {
		t.Fatalf("BuildAnkiPackage failed: %v", err)
	}

	zr, err := zip.NewReader(bytes.NewReader(pkgBytes), int64(len(pkgBytes)))
	if err != nil {
		t.Fatalf("open zip: %v", err)
	}

	var dbBytes []byte
	var mediaBytes []byte
	for _, f := range zr.File {
		rc, openErr := f.Open()
		if openErr != nil {
			t.Fatalf("open %s: %v", f.Name, openErr)
		}
		var buf bytes.Buffer
		_, _ = buf.ReadFrom(rc)
		_ = rc.Close()

		switch f.Name {
		case "collection.anki2":
			dbBytes = buf.Bytes()
		case "media":
			mediaBytes = buf.Bytes()
		}
	}

	if string(mediaBytes) != "{}" {
		t.Fatalf("expected media '{}', got %q", string(mediaBytes))
	}
	if len(dbBytes) == 0 {
		t.Fatal("missing collection.anki2 in zip")
	}

	tmpDB := filepath.Join(t.TempDir(), "test.anki2")
	if err := os.WriteFile(tmpDB, dbBytes, 0o600); err != nil {
		t.Fatalf("write temp db: %v", err)
	}

	db, err := sql.Open("sqlite", tmpDB)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer db.Close()

	var noteCount, cardCount int
	if err := db.QueryRow(`SELECT COUNT(*) FROM notes`).Scan(&noteCount); err != nil {
		t.Fatalf("count notes: %v", err)
	}
	if err := db.QueryRow(`SELECT COUNT(*) FROM cards`).Scan(&cardCount); err != nil {
		t.Fatalf("count cards: %v", err)
	}
	if noteCount != 2 || cardCount != 2 {
		t.Fatalf("expected 2 notes and 2 cards, got notes=%d cards=%d", noteCount, cardCount)
	}

	var flds, tags string
	if err := db.QueryRow(`SELECT flds, tags FROM notes WHERE sfld = 'gezellig'`).Scan(&flds, &tags); err != nil {
		t.Fatalf("query note: %v", err)
	}
	if !strings.Contains(flds, "cozy<br><i>Het was heel gezellig.</i>") {
		t.Fatalf("unexpected flds: %q", flds)
	}
	if tags != " sapling dutch A1 " {
		t.Fatalf("unexpected tags: %q", tags)
	}
}

func TestBuildClozeText(t *testing.T) {
	tests := []struct {
		name        string
		term        string
		context     string
		translation string
		want        string
	}{
		{
			name:        "exact match in sentence",
			term:        "gezellig",
			context:     "Het was heel gezellig.",
			translation: "cozy",
			want:        "Het was heel {{c1::gezellig}}.",
		},
		{
			name:        "case-insensitive preserves original casing",
			term:        "gezellig",
			context:     "Gezellig, kom binnen!",
			translation: "cozy",
			want:        "{{c1::Gezellig}}, kom binnen!",
		},
		{
			name:        "prefers whole-word match over substring inside another word",
			term:        "een",
			context:     "Ik heb geen auto maar een fiets.",
			translation: "a",
			want:        "Ik heb geen auto maar {{c1::een}} fiets.",
		},
		{
			name:        "multi-word phrase with irregular spacing and case difference",
			term:        "af en toe",
			context:     "Af  en toe drink ik koffie.",
			translation: "every now and then",
			want:        "{{c1::Af  en toe}} drink ik koffie.",
		},
		{
			name:        "multi-word phrase respects outer word boundaries",
			term:        "op tijd",
			context:     "Het stoptijdenbord was op tijd zichtbaar.",
			translation: "on time",
			want:        "Het stoptijdenbord was {{c1::op tijd}} zichtbaar.",
		},
		{
			name:        "fallback when conjugated word not literally in sentence",
			term:        "gaan",
			context:     "Hij ging naar huis.",
			translation: "to go",
			want:        "Hij ging naar huis. ({{c1::gaan}})",
		},
		{
			name:        "fallback when no sentence and has translation",
			term:        "amai",
			context:     "",
			translation: "wow",
			want:        "{{c1::amai}} (wow)",
		},
		{
			name:        "fallback when no sentence and no translation",
			term:        "amai",
			context:     "",
			translation: "",
			want:        "{{c1::amai}}",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := BuildClozeText(tc.term, tc.context, tc.translation)
			if got != tc.want {
				t.Fatalf("BuildClozeText(%q, %q, %q) = %q, want %q", tc.term, tc.context, tc.translation, got, tc.want)
			}
		})
	}
}

func TestBuildAnkiPackageWithFormatCloze(t *testing.T) {
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	items := []models.VocabItem{
		{
			ID:           "cloze-1",
			VideoID:      "ZjxhGCbznis",
			VideoTitle:   "Utrecht Walk",
			Dialect:      "nl",
			Level:        "A1",
			Term:         "gezellig",
			Translation:  "cozy",
			Context:      "Gezellig, kom binnen!",
			TimestampSec: 74,
		},
		{
			ID:           "cloze-2",
			VideoID:      "aU-BqBL7tZs",
			VideoTitle:   "Flemish Cafe",
			Dialect:      "fl",
			Level:        "A2",
			Term:         "amai",
			Translation:  "wow",
			TimestampSec: 15,
		},
	}

	pkgBytes, err := BuildAnkiPackageWithFormat("Sapling Cloze Deck", items, AnkiCardFormatCloze, now)
	if err != nil {
		t.Fatalf("BuildAnkiPackageWithFormat failed: %v", err)
	}

	zr, err := zip.NewReader(bytes.NewReader(pkgBytes), int64(len(pkgBytes)))
	if err != nil {
		t.Fatalf("open zip: %v", err)
	}

	var dbBytes []byte
	for _, f := range zr.File {
		if f.Name == "collection.anki2" {
			rc, openErr := f.Open()
			if openErr != nil {
				t.Fatalf("open collection.anki2: %v", openErr)
			}
			var buf bytes.Buffer
			_, _ = buf.ReadFrom(rc)
			_ = rc.Close()
			dbBytes = buf.Bytes()
		}
	}
	if len(dbBytes) == 0 {
		t.Fatal("missing collection.anki2")
	}

	tmpDB := filepath.Join(t.TempDir(), "cloze.anki2")
	if err := os.WriteFile(tmpDB, dbBytes, 0o600); err != nil {
		t.Fatalf("write temp db: %v", err)
	}

	db, err := sql.Open("sqlite", tmpDB)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer db.Close()

	var modelsJSON string
	if err := db.QueryRow(`SELECT models FROM col WHERE id = 1`).Scan(&modelsJSON); err != nil {
		t.Fatalf("query col.models: %v", err)
	}
	if !strings.Contains(modelsJSON, `"type":1`) || !strings.Contains(modelsJSON, `"{{cloze:Text}}"`) {
		t.Fatalf("expected cloze model metadata, got %s", modelsJSON)
	}

	var flds1, flds2 string
	if err := db.QueryRow(`SELECT flds FROM notes WHERE sfld = 'gezellig'`).Scan(&flds1); err != nil {
		t.Fatalf("query cloze-1: %v", err)
	}
	if !strings.HasPrefix(flds1, "{{c1::Gezellig}}, kom binnen!"+ankiUnitSep+"cozy"+ankiUnitSep) {
		t.Fatalf("unexpected cloze flds1: %q", flds1)
	}

	if err := db.QueryRow(`SELECT flds FROM notes WHERE sfld = 'amai'`).Scan(&flds2); err != nil {
		t.Fatalf("query cloze-2: %v", err)
	}
	if !strings.HasPrefix(flds2, "{{c1::amai}} (wow)"+ankiUnitSep+"wow"+ankiUnitSep) {
		t.Fatalf("unexpected cloze fallback flds2: %q", flds2)
	}
}

func TestBuildAnkiPackageWithOptionsFieldSelection(t *testing.T) {
	now := time.Date(2026, 11, 30, 13, 0, 0, 0, time.UTC)
	items := []models.VocabItem{
		{
			ID:                 "sel-1",
			VideoID:            "ZjxhGCbznis",
			VideoTitle:         "Utrecht Walk",
			Dialect:            "nl",
			Level:              "A1",
			Term:               "gezellig",
			Translation:        "cozy",
			Context:            "Het was heel gezellig.",
			ContextTranslation: "It was very cozy.",
			TimestampSec:       74,
		},
	}

	opts := ExportOptions{
		CardFormat: AnkiCardFormatBasic,
		Fields: []ExportField{
			ExportFieldTerm,
			ExportFieldContextTranslation,
			ExportFieldDialect,
		},
	}

	pkgBytes, err := BuildAnkiPackageWithOptions("Custom Fields", items, opts, now)
	if err != nil {
		t.Fatalf("BuildAnkiPackageWithOptions failed: %v", err)
	}

	zr, err := zip.NewReader(bytes.NewReader(pkgBytes), int64(len(pkgBytes)))
	if err != nil {
		t.Fatalf("open zip: %v", err)
	}

	var dbBytes []byte
	for _, f := range zr.File {
		if f.Name == "collection.anki2" {
			rc, openErr := f.Open()
			if openErr != nil {
				t.Fatalf("open collection.anki2: %v", openErr)
			}
			var buf bytes.Buffer
			_, _ = buf.ReadFrom(rc)
			_ = rc.Close()
			dbBytes = buf.Bytes()
		}
	}

	tmpDB := filepath.Join(t.TempDir(), "fields.anki2")
	if err := os.WriteFile(tmpDB, dbBytes, 0o600); err != nil {
		t.Fatalf("write temp db: %v", err)
	}

	db, err := sql.Open("sqlite", tmpDB)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	defer db.Close()

	var flds, tags string
	if err := db.QueryRow(`SELECT flds, tags FROM notes WHERE sfld = 'gezellig'`).Scan(&flds, &tags); err != nil {
		t.Fatalf("query note: %v", err)
	}
	wantFlds := "gezellig" + ankiUnitSep + "It was very cozy." + ankiUnitSep + "Dutch"
	if flds != wantFlds {
		t.Fatalf("unexpected flds: got %q, want %q", flds, wantFlds)
	}
	if tags != " sapling dutch " {
		t.Fatalf("expected only sapling and dutch tags when level is excluded, got %q", tags)
	}
}
