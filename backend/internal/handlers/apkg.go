package handlers

import (
	"archive/zip"
	"bytes"
	"crypto/sha1"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	stdhtml "html"
	"os"
	"path/filepath"
	"regexp"
	"sapling/internal/models"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	_ "modernc.org/sqlite"
)

const ankiUnitSep = "\x1f"

// ExportField identifies an individual vocabulary field selectable during export.
type ExportField string

const (
	ExportFieldTerm               ExportField = "term"
	ExportFieldTranslation        ExportField = "translation"
	ExportFieldContext            ExportField = "context"
	ExportFieldContextTranslation ExportField = "contextTranslation"
	ExportFieldDialect            ExportField = "dialect"
	ExportFieldLevel              ExportField = "level"
	ExportFieldVideo              ExportField = "video"
	ExportFieldStatus             ExportField = "status"
	ExportFieldInDeck             ExportField = "inDeck"
)

// ExportOptions configures Anki card format and which fields are included in an export.
type ExportOptions struct {
	CardFormat AnkiCardFormat
	Fields     []ExportField
}

var defaultDelimitedFields = []ExportField{
	ExportFieldTerm,
	ExportFieldTranslation,
	ExportFieldContext,
	ExportFieldContextTranslation,
	ExportFieldDialect,
	ExportFieldLevel,
	ExportFieldVideo,
	ExportFieldStatus,
	ExportFieldInDeck,
}

var defaultAnkiFields = []ExportField{
	ExportFieldTerm,
	ExportFieldTranslation,
	ExportFieldContext,
	ExportFieldContextTranslation,
	ExportFieldVideo,
}

// ParseExportFields validates user-supplied field names (nil raw means no explicit override).
func ParseExportFields(raw []string) ([]ExportField, bool) {
	if len(raw) == 0 {
		return nil, true
	}

	seen := make(map[ExportField]bool, len(raw))
	parsed := make([]ExportField, 0, len(raw))
	for _, entry := range raw {
		trimmed := strings.TrimSpace(entry)
		if trimmed == "" {
			continue
		}
		var canonical ExportField
		switch strings.ToLower(trimmed) {
		case "term", "word":
			canonical = ExportFieldTerm
		case "translation", "wordtranslation":
			canonical = ExportFieldTranslation
		case "context", "sentence":
			canonical = ExportFieldContext
		case "contexttranslation", "context_translation", "sentencetranslation":
			canonical = ExportFieldContextTranslation
		case "dialect":
			canonical = ExportFieldDialect
		case "level", "cefr":
			canonical = ExportFieldLevel
		case "video", "source", "timestamp":
			canonical = ExportFieldVideo
		case "status":
			canonical = ExportFieldStatus
		case "indeck", "in_deck":
			canonical = ExportFieldInDeck
		default:
			return nil, false
		}
		if !seen[canonical] {
			seen[canonical] = true
			parsed = append(parsed, canonical)
		}
	}

	if len(parsed) == 0 {
		return nil, false
	}
	return parsed, true
}

func resolveExportFieldMap(fields []ExportField, defaults []ExportField) (map[ExportField]bool, bool) {
	explicit := len(fields) > 0
	chosen := defaults
	if explicit {
		chosen = fields
	}
	set := make(map[ExportField]bool, len(chosen))
	for _, f := range chosen {
		set[f] = true
	}
	return set, explicit
}

// AnkiCardFormat controls whether Anki exports generate Basic or Cloze Deletion cards.
type AnkiCardFormat string

const (
	AnkiCardFormatBasic AnkiCardFormat = "basic"
	AnkiCardFormatCloze AnkiCardFormat = "cloze"
)

// ParseAnkiCardFormat validates an optional cardFormat parameter (defaults to basic).
func ParseAnkiCardFormat(raw string) (AnkiCardFormat, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", "basic":
		return AnkiCardFormatBasic, true
	case "cloze":
		return AnkiCardFormatCloze, true
	default:
		return "", false
	}
}

func isClozeWordRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsDigit(r)
}

func hasWordBoundaries(s string, start, end int) bool {
	if start > 0 {
		prev, _ := utf8.DecodeLastRuneInString(s[:start])
		if isClozeWordRune(prev) {
			return false
		}
	}
	if end < len(s) {
		next, _ := utf8.DecodeRuneInString(s[end:])
		if isClozeWordRune(next) {
			return false
		}
	}
	return true
}

// BuildClozeText creates an Anki {{c1::...}} cloze deletion from term and its sentence context.
func BuildClozeText(term, context, translation string) string {
	trimmedTerm := strings.TrimSpace(term)
	trimmedCtx := strings.TrimSpace(context)
	trimmedTranslation := strings.TrimSpace(translation)

	if trimmedTerm == "" {
		return trimmedCtx
	}
	if trimmedCtx == "" {
		if trimmedTranslation != "" {
			return fmt.Sprintf("{{c1::%s}} (%s)", trimmedTerm, trimmedTranslation)
		}
		return fmt.Sprintf("{{c1::%s}}", trimmedTerm)
	}

	words := strings.Fields(trimmedTerm)
	if len(words) == 0 {
		return trimmedCtx
	}
	quotedWords := make([]string, len(words))
	for i, w := range words {
		quotedWords[i] = regexp.QuoteMeta(w)
	}
	pattern := regexp.MustCompile(`(?i)` + strings.Join(quotedWords, `\s+`))
	matches := pattern.FindAllStringIndex(trimmedCtx, -1)
	chosenStart, chosenEnd := -1, -1

	for _, match := range matches {
		if hasWordBoundaries(trimmedCtx, match[0], match[1]) {
			chosenStart, chosenEnd = match[0], match[1]
			break
		}
	}
	if chosenStart == -1 && len(matches) > 0 {
		chosenStart, chosenEnd = matches[0][0], matches[0][1]
	}

	if chosenStart >= 0 {
		return trimmedCtx[:chosenStart] + "{{c1::" + trimmedCtx[chosenStart:chosenEnd] + "}}" + trimmedCtx[chosenEnd:]
	}
	return fmt.Sprintf("%s ({{c1::%s}})", trimmedCtx, trimmedTerm)
}

// BuildAnkiPackage builds a standalone Basic Anki .apkg archive containing collection.anki2 and media.
func BuildAnkiPackage(deckName string, items []models.VocabItem, now time.Time) ([]byte, error) {
	return BuildAnkiPackageWithFormat(deckName, items, AnkiCardFormatBasic, now)
}

// BuildAnkiPackageWithFormat builds a standalone Anki .apkg archive for Basic or Cloze Deletion cards.
func BuildAnkiPackageWithFormat(deckName string, items []models.VocabItem, cardFormat AnkiCardFormat, now time.Time) ([]byte, error) {
	return BuildAnkiPackageWithOptions(deckName, items, ExportOptions{CardFormat: cardFormat}, now)
}

// BuildAnkiPackageWithOptions builds a standalone Anki .apkg archive using the requested card format and fields.
func BuildAnkiPackageWithOptions(deckName string, items []models.VocabItem, opts ExportOptions, now time.Time) ([]byte, error) {
	cardFormat := opts.CardFormat
	if cardFormat != AnkiCardFormatCloze {
		cardFormat = AnkiCardFormatBasic
	}
	if strings.TrimSpace(deckName) == "" {
		deckName = "Sapling"
	}
	if now.IsZero() {
		now = time.Now().UTC()
	}

	tmpDir, err := os.MkdirTemp("", "sapling-apkg-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(tmpDir)

	dbPath := filepath.Join(tmpDir, "collection.anki2")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	defer db.Close()

	if err := initAnkiSchema(db); err != nil {
		return nil, err
	}

	modelID := int64(1700000000001)
	if cardFormat == AnkiCardFormatCloze {
		modelID = int64(1700000000003)
	}
	deckID := int64(1700000000002)

	if err := insertAnkiCollectionMeta(db, modelID, deckID, deckName, cardFormat, now); err != nil {
		return nil, err
	}

	if err := insertAnkiNotesAndCards(db, modelID, deckID, items, cardFormat, opts.Fields, now); err != nil {
		return nil, err
	}

	if err := db.Close(); err != nil {
		return nil, err
	}

	dbBytes, err := os.ReadFile(dbPath)
	if err != nil {
		return nil, err
	}

	var zipBuf bytes.Buffer
	zw := zip.NewWriter(&zipBuf)

	dbFile, err := zw.Create("collection.anki2")
	if err != nil {
		return nil, err
	}
	if _, err := dbFile.Write(dbBytes); err != nil {
		return nil, err
	}

	mediaFile, err := zw.Create("media")
	if err != nil {
		return nil, err
	}
	if _, err := mediaFile.Write([]byte("{}")); err != nil {
		return nil, err
	}

	if err := zw.Close(); err != nil {
		return nil, err
	}

	return zipBuf.Bytes(), nil
}

func initAnkiSchema(db *sql.DB) error {
	statements := []string{
		`CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null)`,
		`CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld text not null, csum integer not null, flags integer not null, data text not null)`,
		`CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null)`,
		`CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null)`,
		`CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null)`,
		`CREATE INDEX ix_notes_usn on notes (usn)`,
		`CREATE INDEX ix_cards_usn on cards (usn)`,
		`CREATE INDEX ix_revlog_usn on revlog (usn)`,
		`CREATE INDEX ix_cards_nid on cards (nid)`,
		`CREATE INDEX ix_cards_sched on cards (did, queue, due)`,
		`CREATE INDEX ix_revlog_cid on revlog (cid)`,
		`CREATE INDEX ix_notes_csum on notes (csum)`,
	}

	for _, stmt := range statements {
		if _, err := db.Exec(stmt); err != nil {
			return err
		}
	}
	return nil
}

func insertAnkiCollectionMeta(db *sql.DB, modelID, deckID int64, deckName string, cardFormat AnkiCardFormat, now time.Time) error {
	nowSec := now.Unix()
	nowMs := now.UnixMilli()

	confBytes, err := json.Marshal(map[string]any{
		"nextPos":       1,
		"estTimes":      true,
		"activeDecks":   []int64{1},
		"sortType":      "noteFld",
		"timeLim":       0,
		"sortBackwards": false,
		"addToCur":      true,
		"curDeck":       1,
		"newBury":       true,
		"newSpread":     0,
		"dueCounts":     true,
		"curModel":      strconv.FormatInt(modelID, 10),
		"collapseTime":  1200,
	})
	if err != nil {
		return err
	}

	modelName := "Sapling Vocab"
	modelType := 0
	fields := []map[string]any{
		{"name": "Front", "ord": 0, "sticky": false, "rtl": false, "font": "Arial", "size": 20},
		{"name": "Back", "ord": 1, "sticky": false, "rtl": false, "font": "Arial", "size": 20},
		{"name": "Source", "ord": 2, "sticky": false, "rtl": false, "font": "Arial", "size": 14},
	}
	templates := []map[string]any{
		{
			"name":  "Card 1",
			"ord":   0,
			"qfmt":  "{{Front}}",
			"afmt":  "{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}{{#Source}}<br><br><small>{{Source}}</small>{{/Source}}",
			"bqfmt": "",
			"bafmt": "",
			"did":   nil,
			"bfont": "",
			"bsize": 0,
		},
	}
	req := [][]any{{0, "all", []int{0}}}

	if cardFormat == AnkiCardFormatCloze {
		modelName = "Sapling Cloze"
		modelType = 1
		fields = []map[string]any{
			{"name": "Text", "ord": 0, "sticky": false, "rtl": false, "font": "Arial", "size": 20},
			{"name": "Back Extra", "ord": 1, "sticky": false, "rtl": false, "font": "Arial", "size": 20},
			{"name": "Source", "ord": 2, "sticky": false, "rtl": false, "font": "Arial", "size": 14},
		}
		templates = []map[string]any{
			{
				"name":  "Cloze",
				"ord":   0,
				"qfmt":  "{{cloze:Text}}",
				"afmt":  "{{cloze:Text}}\n\n<hr id=answer>\n\n{{Back Extra}}{{#Source}}<br><br><small>{{Source}}</small>{{/Source}}",
				"bqfmt": "",
				"bafmt": "",
				"did":   nil,
				"bfont": "",
				"bsize": 0,
			},
		}
		req = [][]any{{0, "any", []int{0}}}
	}

	modelsBytes, err := json.Marshal(map[string]any{
		strconv.FormatInt(modelID, 10): map[string]any{
			"id":        modelID,
			"name":      modelName,
			"type":      modelType,
			"mod":       nowSec,
			"usn":       -1,
			"sortf":     0,
			"did":       deckID,
			"tmpls":     templates,
			"flds":      fields,
			"css":       ".card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }\n.cloze { font-weight: bold; color: blue; }",
			"latexPre":  "",
			"latexPost": "",
			"req":       req,
		},
	})
	if err != nil {
		return err
	}

	decksBytes, err := json.Marshal(map[string]any{
		"1": map[string]any{
			"id":   1,
			"name": "Default",
			"mod":  nowSec,
			"usn":  0,
			"conf": 1,
			"desc": "",
		},
		strconv.FormatInt(deckID, 10): map[string]any{
			"id":   deckID,
			"name": deckName,
			"mod":  nowSec,
			"usn":  0,
			"conf": 1,
			"desc": "Exported from Sapling",
		},
	})
	if err != nil {
		return err
	}

	dconfBytes, err := json.Marshal(map[string]any{
		"1": map[string]any{
			"id":       1,
			"name":     "Default",
			"mod":      0,
			"usn":      0,
			"maxTaken": 60,
			"autoplay": true,
			"timer":    0,
			"replayq":  true,
			"new":      map[string]any{"bury": true, "delays": []int{1, 10}, "initialFactor": 2500, "ints": []int{1, 4, 7}, "order": 1, "perDay": 20},
			"rev":      map[string]any{"bury": true, "ease4": 1.3, "fuzz": 0.05, "ivlFct": 1, "maxIvl": 36500, "minSpace": 1, "perDay": 200},
			"lapse":    map[string]any{"delays": []int{10}, "leechAction": 0, "leechFails": 8, "minInt": 1, "mult": 0},
		},
	})
	if err != nil {
		return err
	}

	_, err = db.Exec(
		`INSERT INTO col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, '{}')`,
		nowSec, nowMs, nowMs, string(confBytes), string(modelsBytes), string(decksBytes), string(dconfBytes),
	)
	return err
}

func formatAnkiSourceMetadata(item models.VocabItem, selected map[ExportField]bool, explicitFields bool) string {
	parts := []string{}
	if selected[ExportFieldVideo] {
		sourceLabel := sanitizeAnkiField(item.VideoTitle)
		if sourceLabel == "" {
			sourceLabel = sanitizeAnkiField(item.VideoID)
		}
		if item.TimestampSec > 0 || sourceLabel != "" {
			parts = append(parts, strings.TrimSpace(fmt.Sprintf("%s @ %s", sourceLabel, formatTimestamp(item.TimestampSec))))
		}
	}
	if explicitFields && selected[ExportFieldDialect] {
		if label := formatDialectLabel(item.Dialect); label != "" {
			parts = append(parts, label)
		}
	}
	if explicitFields && selected[ExportFieldLevel] {
		if lvl := strings.TrimSpace(item.Level); lvl != "" {
			parts = append(parts, lvl)
		}
	}
	return strings.Join(parts, " • ")
}

func buildAnkiTagsForFields(item models.VocabItem, selected map[ExportField]bool, explicitFields bool) string {
	tags := []string{"sapling"}
	if !explicitFields || selected[ExportFieldDialect] {
		switch strings.ToLower(item.Dialect) {
		case "nl":
			tags = append(tags, "dutch")
		case "fl":
			tags = append(tags, "flemish")
		}
	}
	if !explicitFields || selected[ExportFieldLevel] {
		if lvl := strings.TrimSpace(item.Level); lvl != "" {
			tags = append(tags, strings.ReplaceAll(lvl, " ", "_"))
		}
	}
	return strings.Join(tags, " ")
}

func insertAnkiNotesAndCards(db *sql.DB, modelID, deckID int64, items []models.VocabItem, cardFormat AnkiCardFormat, fields []ExportField, now time.Time) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	noteStmt, err := tx.Prepare(`INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, '')`)
	if err != nil {
		return err
	}
	defer noteStmt.Close()

	cardStmt, err := tx.Prepare(`INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?, ?, ?, 0, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '')`)
	if err != nil {
		return err
	}
	defer cardStmt.Close()

	baseID := now.UnixMilli()
	modSec := now.Unix()
	selected, explicitFields := resolveExportFieldMap(fields, defaultAnkiFields)

	for idx, item := range items {
		noteID := baseID + int64(idx*2)
		cardID := noteID + 1

		source := stdhtml.EscapeString(formatAnkiSourceMetadata(item, selected, explicitFields))

		var primaryField, secondaryField, sfld string
		if cardFormat == AnkiCardFormatCloze {
			ctxVal := ""
			if selected[ExportFieldContext] {
				ctxVal = item.Context
			}
			hintTr := ""
			if selected[ExportFieldTranslation] {
				hintTr = item.Translation
			}
			clozeRaw := BuildClozeText(item.Term, ctxVal, hintTr)
			primaryField = stdhtml.EscapeString(clozeRaw)

			extraParts := []string{}
			if selected[ExportFieldTranslation] {
				if tr := strings.TrimSpace(item.Translation); tr != "" {
					extraParts = append(extraParts, stdhtml.EscapeString(tr))
				}
			}
			if selected[ExportFieldContextTranslation] {
				if ctxTr := strings.TrimSpace(item.ContextTranslation); ctxTr != "" {
					extraParts = append(extraParts, stdhtml.EscapeString(ctxTr))
				}
			}
			secondaryField = strings.Join(extraParts, "<br>")
			sfld = strings.TrimSpace(item.Term)
		} else {
			if selected[ExportFieldTerm] {
				primaryField = stdhtml.EscapeString(strings.TrimSpace(item.Term))
			}
			backParts := []string{}
			if selected[ExportFieldTranslation] {
				if tr := strings.TrimSpace(item.Translation); tr != "" {
					backParts = append(backParts, stdhtml.EscapeString(tr))
				}
			}
			if selected[ExportFieldContext] {
				if ctx := strings.TrimSpace(item.Context); ctx != "" {
					backParts = append(backParts, "<i>"+stdhtml.EscapeString(ctx)+"</i>")
				}
			}
			if selected[ExportFieldContextTranslation] {
				if ctxTr := strings.TrimSpace(item.ContextTranslation); ctxTr != "" {
					backParts = append(backParts, stdhtml.EscapeString(ctxTr))
				}
			}
			secondaryField = strings.Join(backParts, "<br>")
			sfld = strings.TrimSpace(item.Term)
		}

		flds := strings.Join([]string{primaryField, secondaryField, source}, ankiUnitSep)
		csum := ankiChecksum(sfld)
		guid := ankiNoteGUID(item, cardFormat, noteID)
		tags := " " + buildAnkiTagsForFields(item, selected, explicitFields) + " "

		if _, err := noteStmt.Exec(noteID, guid, modelID, modSec, tags, flds, sfld, csum); err != nil {
			return err
		}
		if _, err := cardStmt.Exec(cardID, noteID, deckID, modSec, idx+1); err != nil {
			return err
		}
	}

	return tx.Commit()
}

func ankiChecksum(sfld string) int64 {
	sum := sha1.Sum([]byte(sfld))
	hexStr := hex.EncodeToString(sum[:])
	val, err := strconv.ParseUint(hexStr[:8], 16, 64)
	if err != nil {
		return 0
	}
	return int64(val)
}

func ankiNoteGUID(item models.VocabItem, cardFormat AnkiCardFormat, fallback int64) string {
	seed := strings.TrimSpace(item.ID)
	if seed == "" {
		seed = fmt.Sprintf("%s:%s:%d", item.VideoID, item.Term, fallback)
	}
	if cardFormat == AnkiCardFormatCloze {
		seed += ":cloze"
	}
	sum := sha1.Sum([]byte(seed))
	return hex.EncodeToString(sum[:])[:10]
}
