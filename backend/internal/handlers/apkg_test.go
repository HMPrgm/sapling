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
