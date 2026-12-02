package handlers

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sapling/internal/auth"
	"sapling/internal/models"
	"sapling/internal/srs"
	"sapling/internal/store"
	"strconv"
	"strings"
	"time"
)

// VocabHandler serves authenticated vocabulary notes, study deck, and export endpoints.
type VocabHandler struct {
	Store    store.VocabStore
	Videos   store.VideoStore
	Stats    store.ReviewStatsStore
	Sessions *auth.SessionManager
}

// NewVocabHandler constructs a VocabHandler with its backing stores and session manager.
func NewVocabHandler(vocabStore store.VocabStore, videoStore store.VideoStore, sessions *auth.SessionManager) *VocabHandler {
	return &VocabHandler{
		Store:    vocabStore,
		Videos:   videoStore,
		Sessions: sessions,
	}
}

type createVocabRequest struct {
	VideoID            string `json:"videoId"`
	VideoTitle         string `json:"videoTitle"`
	Dialect            string `json:"dialect"`
	Level              string `json:"level"`
	Term               string `json:"term"`
	Translation        string `json:"translation"`
	Context            string `json:"context"`
	ContextTranslation string `json:"contextTranslation"`
	TimestampSec       int    `json:"timestampSec"`
	InDeck             bool   `json:"inDeck"`
	Status             string `json:"status"`
}

type updateVocabRequest struct {
	Term               *string    `json:"term"`
	Translation        *string    `json:"translation"`
	Context            *string    `json:"context"`
	ContextTranslation *string    `json:"contextTranslation"`
	TimestampSec       *int       `json:"timestampSec"`
	InDeck             *bool      `json:"inDeck"`
	Status             *string    `json:"status"`
	Suspended          *bool      `json:"suspended"`
	Buried             *bool      `json:"buried"`
	BuriedUntil        *time.Time `json:"buriedUntil"`
}

type addToDeckRequest struct {
	IDs []string `json:"ids"`
}

func requireSessionUserID(w http.ResponseWriter, r *http.Request, sessions *auth.SessionManager) (string, bool) {
	if sessions == nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Not authenticated"})
		return "", false
	}
	userID, err := sessions.UserIDFromRequest(r)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Not authenticated"})
		return "", false
	}
	return userID, true
}

type vocabFieldErrors map[string]string

func writeVocabValidationError(w http.ResponseWriter, fieldErrors vocabFieldErrors, multiMsg string) {
	msg := multiMsg
	if len(fieldErrors) == 1 {
		for _, fieldMsg := range fieldErrors {
			msg = fieldMsg
			break
		}
	}
	writeJSON(w, http.StatusBadRequest, map[string]any{
		"error":       msg,
		"fieldErrors": fieldErrors,
	})
}

func validateRequiredVocabCreate(term, translation, ctxText, ctxTranslation string) vocabFieldErrors {
	errs := make(vocabFieldErrors)
	if term == "" {
		errs["term"] = "Word or phrase is required."
	}
	if translation == "" {
		errs["translation"] = "Word English translation is required."
	}
	if ctxText == "" {
		errs["context"] = "Sentence is required."
	}
	if ctxTranslation == "" {
		errs["contextTranslation"] = "Sentence English translation is required."
	}
	return errs
}

func (h *VocabHandler) requireUserID(w http.ResponseWriter, r *http.Request) (string, bool) {
	return requireSessionUserID(w, r, h.Sessions)
}

func parseVocabFilter(r *http.Request) (store.VocabFilter, error) {
	q := r.URL.Query()
	filter := store.VocabFilter{
		VideoID: strings.TrimSpace(q.Get("videoId")),
	}

	if rawInDeck := strings.TrimSpace(q.Get("inDeck")); rawInDeck != "" {
		parsed, err := strconv.ParseBool(rawInDeck)
		if err != nil {
			return filter, errors.New("inDeck must be 'true' or 'false'")
		}
		filter.InDeck = &parsed
	}

	if rawDialect := strings.ToLower(strings.TrimSpace(q.Get("dialect"))); rawDialect != "" {
		if rawDialect != "nl" && rawDialect != "fl" {
			return filter, errors.New("dialect must be 'nl' or 'fl'")
		}
		filter.Dialect = rawDialect
	}

	if rawStatus := strings.ToLower(strings.TrimSpace(q.Get("status"))); rawStatus != "" {
		if !models.IsValidVocabStatus(rawStatus) {
			return filter, errors.New("status must be 'new', 'learning', or 'known'")
		}
		filter.Status = rawStatus
	}

	if rawCategory := strings.ToLower(strings.TrimSpace(q.Get("category"))); rawCategory != "" {
		if !models.IsValidCardCategory(rawCategory) {
			return filter, errors.New("category must be one of new, learning, relearning, young, mature, suspended, buried")
		}
		filter.Category = rawCategory
		filter.Now = time.Now().UTC()
	}

	if rawDueOnly := strings.TrimSpace(q.Get("dueOnly")); rawDueOnly != "" {
		parsedDue, err := strconv.ParseBool(rawDueOnly)
		if err != nil {
			return filter, errors.New("dueOnly must be 'true' or 'false'")
		}
		filter.DueOnly = parsedDue
		filter.Now = time.Now().UTC()
	}

	return filter, nil
}

func buildRatingPreviewMap(items []models.VocabItem, now time.Time) map[string]map[string]string {
	out := make(map[string]map[string]string, len(items))
	for _, item := range items {
		previews, err := srs.PreviewAllRatings(item, now)
		if err != nil {
			continue
		}
		perRating := make(map[string]string, len(previews))
		for _, p := range previews {
			perRating[string(p.Rating)] = p.IntervalLabel
		}
		out[item.ID] = perRating
	}
	return out
}

// ListVocab returns the authenticated user's saved vocabulary items, optionally filtered.
func (h *VocabHandler) ListVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	filter, err := parseVocabFilter(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	items, err := h.Store.ListVocab(r.Context(), userID, filter)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to load vocabulary"})
		return
	}

	now := time.Now().UTC()
	if filter.DueOnly {
		srs.SortDueQueue(items)
	}

	queueCounts := srs.CountDueQueue(items, now)
	categoryCounts := srs.CountCategories(items, now)
	resp := map[string]any{
		"items":          items,
		"queueCounts":    queueCounts,
		"categoryCounts": categoryCounts,
	}

	if h.Stats != nil {
		if stats, err := h.Stats.GetReviewStats(r.Context(), userID, now); err == nil {
			resp["reviewStats"] = stats
		}
	}

	includePreviews, _ := strconv.ParseBool(strings.TrimSpace(r.URL.Query().Get("includePreviews")))
	if filter.DueOnly || includePreviews {
		resp["ratingPreviews"] = buildRatingPreviewMap(items, now)
	}

	writeJSON(w, http.StatusOK, resp)
}

// CreateVocab saves a new vocabulary note for the authenticated user.
func (h *VocabHandler) CreateVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	var req createVocabRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	videoID := strings.TrimSpace(req.VideoID)
	term := strings.TrimSpace(req.Term)
	translation := strings.TrimSpace(req.Translation)
	contextText := strings.TrimSpace(req.Context)
	contextTranslation := strings.TrimSpace(req.ContextTranslation)

	if videoID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "videoId is required"})
		return
	}
	if fieldErrs := validateRequiredVocabCreate(term, translation, contextText, contextTranslation); len(fieldErrs) > 0 {
		writeVocabValidationError(w, fieldErrs, "Word, translation, sentence, and sentence translation are all required.")
		return
	}

	dialect := strings.ToLower(strings.TrimSpace(req.Dialect))
	if dialect != "" && dialect != "nl" && dialect != "fl" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "dialect must be 'nl' or 'fl'"})
		return
	}

	statusVal := strings.ToLower(strings.TrimSpace(req.Status))
	if statusVal == "" {
		statusVal = models.VocabStatusNew
	} else if !models.IsValidVocabStatus(statusVal) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "status must be 'new', 'learning', or 'known'"})
		return
	}

	videoTitle := strings.TrimSpace(req.VideoTitle)
	level := strings.ToUpper(strings.TrimSpace(req.Level))
	if h.Videos != nil && (videoTitle == "" || dialect == "" || level == "") {
		if video, err := h.Videos.GetVideo(r.Context(), videoID); err == nil && video != nil {
			if videoTitle == "" {
				videoTitle = video.Title
			}
			if dialect == "" {
				dialect = video.Dialect
			}
			if level == "" {
				level = video.Level
			}
		}
	}

	vocabID, err := auth.GenerateRandomHex(16)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to generate vocab ID"})
		return
	}

	now := time.Now().UTC()
	item := models.VocabItem{
		ID:                 vocabID,
		UserID:             userID,
		VideoID:            videoID,
		VideoTitle:         videoTitle,
		Dialect:            dialect,
		Level:              level,
		Term:               term,
		Translation:        translation,
		Context:            contextText,
		ContextTranslation: contextTranslation,
		TimestampSec:       req.TimestampSec,
		InDeck:             req.InDeck,
		Status:             statusVal,
		CreatedAt:          now,
		UpdatedAt:          now,
	}
	store.NormalizeVocabItem(&item)

	if err := h.Store.SaveVocab(r.Context(), item); err != nil {
		if errors.Is(err, store.ErrInvalidVocab) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid vocabulary entry"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to save vocabulary"})
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{"item": item})
}

// UpdateVocab applies partial updates to an existing vocabulary item owned by the user.
func (h *VocabHandler) UpdateVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	vocabID := extractVocabID(r)
	if vocabID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Missing vocab ID"})
		return
	}

	var req updateVocabRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	existing, err := h.Store.GetVocab(r.Context(), userID, vocabID)
	if err != nil {
		if errors.Is(err, store.ErrVocabNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Vocab item not found"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to load vocabulary"})
		return
	}

	patchErrs := make(vocabFieldErrors)
	if req.Term != nil {
		trimmed := strings.TrimSpace(*req.Term)
		if trimmed == "" {
			patchErrs["term"] = "Word or phrase cannot be empty."
		} else {
			existing.Term = trimmed
		}
	}
	if req.Translation != nil {
		trimmed := strings.TrimSpace(*req.Translation)
		if trimmed == "" {
			patchErrs["translation"] = "Word English translation cannot be empty."
		} else {
			existing.Translation = trimmed
		}
	}
	if req.Context != nil {
		trimmed := strings.TrimSpace(*req.Context)
		if trimmed == "" {
			patchErrs["context"] = "Sentence cannot be empty."
		} else {
			existing.Context = trimmed
		}
	}
	if req.ContextTranslation != nil {
		trimmed := strings.TrimSpace(*req.ContextTranslation)
		if trimmed == "" {
			patchErrs["contextTranslation"] = "Sentence English translation cannot be empty."
		} else {
			existing.ContextTranslation = trimmed
		}
	}
	if len(patchErrs) > 0 {
		writeVocabValidationError(w, patchErrs, "Required note fields cannot be cleared.")
		return
	}
	if req.TimestampSec != nil {
		existing.TimestampSec = *req.TimestampSec
	}
	if req.InDeck != nil {
		existing.InDeck = *req.InDeck
	}
	now := time.Now().UTC()
	if req.Suspended != nil {
		existing.Suspended = *req.Suspended
	}
	if req.BuriedUntil != nil {
		if req.BuriedUntil.IsZero() {
			existing.BuriedUntil = nil
		} else {
			buriedAt := req.BuriedUntil.UTC()
			existing.BuriedUntil = &buriedAt
		}
	} else if req.Buried != nil {
		if *req.Buried {
			nextDay := srs.NextDayStartUTC(now)
			existing.BuriedUntil = &nextDay
		} else {
			existing.BuriedUntil = nil
		}
	}
	if req.Status != nil {
		nextStatus := strings.ToLower(strings.TrimSpace(*req.Status))
		if !models.IsValidVocabStatus(nextStatus) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "status must be 'new', 'learning', or 'known'"})
			return
		}
		existing.Status = nextStatus
		switch nextStatus {
		case models.VocabStatusNew:
			existing.CardState = models.CardStateNew
			existing.IntervalDays = 0
			existing.StepIndex = 0
			existing.DueAt = nil
		case models.VocabStatusLearning:
			if existing.CardState == "" || existing.CardState == models.CardStateNew || existing.CardState == models.CardStateReview {
				existing.CardState = models.CardStateLearning
				existing.StepIndex = 0
				dueNow := now
				existing.DueAt = &dueNow
			}
		case models.VocabStatusKnown:
			if existing.CardState != models.CardStateReview {
				existing.CardState = models.CardStateReview
				if existing.IntervalDays <= 0 {
					existing.IntervalDays = 1
				}
				if existing.DueAt == nil {
					nextDue := now.Add(24 * time.Hour)
					existing.DueAt = &nextDue
				}
			}
		}
	}

	existing.UpdatedAt = now
	store.NormalizeVocabItem(existing)

	if err := h.Store.SaveVocab(r.Context(), *existing); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to update vocabulary"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"item": existing})
}

type reviewVocabRequest struct {
	Rating string `json:"rating"`
}

// ReviewVocab applies an SM-2 rating (again, hard, good, easy), updates the card schedule, and records review activity.
func (h *VocabHandler) ReviewVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	vocabID := strings.TrimSpace(r.PathValue("id"))
	if vocabID == "" {
		trimmedPath := strings.TrimPrefix(r.URL.Path, "/api/vocab/")
		vocabID = strings.TrimSpace(strings.TrimSuffix(trimmedPath, "/review"))
	}
	if vocabID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Missing vocab ID"})
		return
	}

	var req reviewVocabRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}
	rating, validRating := srs.ParseReviewRating(req.Rating)
	if !validRating {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "rating must be 'again', 'hard', 'good', or 'easy'"})
		return
	}

	existing, err := h.Store.GetVocab(r.Context(), userID, vocabID)
	if err != nil {
		if errors.Is(err, store.ErrVocabNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Vocab item not found"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to load vocabulary"})
		return
	}

	now := time.Now().UTC()
	wasNewCard := existing.CardState == "" || existing.CardState == models.CardStateNew
	scheduled, err := srs.ApplyReview(*existing, rating, now)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	store.NormalizeVocabItem(&scheduled.Item)

	if err := h.Store.SaveVocab(r.Context(), scheduled.Item); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to save scheduled review"})
		return
	}

	var stats models.ReviewStats
	if h.Stats != nil {
		recorded, statsErr := h.Stats.RecordReview(r.Context(), userID, wasNewCard, now)
		if statsErr != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to record review stats"})
			return
		}
		stats = recorded
	}

	nextPreviews := buildRatingPreviewMap([]models.VocabItem{scheduled.Item}, now)[scheduled.Item.ID]

	writeJSON(w, http.StatusOK, map[string]any{
		"item":          scheduled.Item,
		"rating":        scheduled.Rating,
		"intervalLabel": scheduled.IntervalLabel,
		"nextPreviews":  nextPreviews,
		"reviewStats":   stats,
	})
}

// AddToDeck bulk-promotes the given vocab IDs into the user's study deck.
func (h *VocabHandler) AddToDeck(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	var req addToDeckRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}
	if len(req.IDs) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ids must not be empty"})
		return
	}

	updated, err := h.Store.AddToDeck(r.Context(), userID, req.IDs, time.Now().UTC())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to add vocabulary to study deck"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"items": updated})
}

// DeleteVocab removes a vocabulary item owned by the authenticated user.
func (h *VocabHandler) DeleteVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	vocabID := extractVocabID(r)
	if vocabID == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Missing vocab ID"})
		return
	}

	if err := h.Store.DeleteVocab(r.Context(), userID, vocabID); err != nil {
		if errors.Is(err, store.ErrVocabNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "Vocab item not found"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to delete vocabulary"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

type exportVocabRequest struct {
	Format     string             `json:"format"`
	CardFormat string             `json:"cardFormat"`
	Fields     []string           `json:"fields"`
	DeckName   string             `json:"deckName"`
	Items      []models.VocabItem `json:"items"`
}

// ExportVocab downloads the user's filtered vocabulary in CSV, TSV, Anki text, or Anki .apkg format.
func (h *VocabHandler) ExportVocab(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.requireUserID(w, r)
	if !ok {
		return
	}

	format := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("format")))
	if format == "" {
		format = "csv"
	}
	if !isSupportedExportFormat(format) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format must be 'csv', 'tsv', 'anki', or 'apkg'"})
		return
	}

	cardFormat, validCardFormat := ParseAnkiCardFormat(r.URL.Query().Get("cardFormat"))
	if !validCardFormat {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cardFormat must be 'basic' or 'cloze'"})
		return
	}

	var rawFields []string
	if rawFieldsParam := strings.TrimSpace(r.URL.Query().Get("fields")); rawFieldsParam != "" {
		rawFields = strings.Split(rawFieldsParam, ",")
	}
	fields, validFields := ParseExportFields(rawFields)
	if !validFields {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "fields contains an unsupported export field"})
		return
	}

	filter, err := parseVocabFilter(r)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	items, err := h.Store.ListVocab(r.Context(), userID, filter)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to export vocabulary"})
		return
	}

	if rawIDs := strings.TrimSpace(r.URL.Query().Get("ids")); rawIDs != "" {
		wanted := make(map[string]struct{})
		for _, id := range strings.Split(rawIDs, ",") {
			if trimmed := strings.TrimSpace(id); trimmed != "" {
				wanted[trimmed] = struct{}{}
			}
		}
		if len(wanted) > 0 {
			filtered := make([]models.VocabItem, 0, len(items))
			for _, item := range items {
				if _, ok := wanted[item.ID]; ok {
					filtered = append(filtered, item)
				}
			}
			items = filtered
		}
	}

	writeVocabExport(w, format, ExportOptions{CardFormat: cardFormat, Fields: fields}, r.URL.Query().Get("deckName"), items)
}

// ExportVocabFromBody generates an export file directly from the submitted items (supports guests and selected subsets).
func (h *VocabHandler) ExportVocabFromBody(w http.ResponseWriter, r *http.Request) {
	var req exportVocabRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	format := strings.ToLower(strings.TrimSpace(req.Format))
	if format == "" {
		format = "apkg"
	}
	if !isSupportedExportFormat(format) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "format must be 'csv', 'tsv', 'anki', or 'apkg'"})
		return
	}

	cardFormat, validCardFormat := ParseAnkiCardFormat(req.CardFormat)
	if !validCardFormat {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cardFormat must be 'basic' or 'cloze'"})
		return
	}

	fields, validFields := ParseExportFields(req.Fields)
	if !validFields {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "fields contains an unsupported export field"})
		return
	}

	if len(req.Items) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "items must not be empty"})
		return
	}

	writeVocabExport(w, format, ExportOptions{CardFormat: cardFormat, Fields: fields}, req.DeckName, req.Items)
}

func isSupportedExportFormat(format string) bool {
	return format == "csv" || format == "tsv" || format == "anki" || format == "apkg"
}

func writeVocabExport(w http.ResponseWriter, format string, opts ExportOptions, deckName string, items []models.VocabItem) {
	var payload []byte
	var contentType string
	var filename string
	var err error

	switch format {
	case "csv":
		payload, err = formatDelimitedVocab(items, ',', opts.Fields)
		contentType = "text/csv; charset=utf-8"
		filename = "sapling-vocab.csv"
	case "tsv":
		payload, err = formatDelimitedVocab(items, '\t', opts.Fields)
		contentType = "text/tab-separated-values; charset=utf-8"
		filename = "sapling-vocab.tsv"
	case "anki":
		payload = formatAnkiVocab(items, opts.CardFormat, opts.Fields)
		contentType = "text/plain; charset=utf-8"
		if opts.CardFormat == AnkiCardFormatCloze {
			filename = "sapling-anki-cloze.txt"
		} else {
			filename = "sapling-anki.txt"
		}
	case "apkg":
		payload, err = BuildAnkiPackageWithOptions(deckName, items, opts, time.Now().UTC())
		contentType = "application/octet-stream"
		if opts.CardFormat == AnkiCardFormatCloze {
			filename = "sapling-vocab-cloze.apkg"
		} else {
			filename = "sapling-vocab.apkg"
		}
	}
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to format vocabulary export"})
		return
	}

	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(payload)
}

func extractVocabID(r *http.Request) string {
	id := r.PathValue("id")
	if id == "" {
		id = strings.TrimPrefix(r.URL.Path, "/api/vocab/")
	}
	return strings.TrimSpace(id)
}

func formatDelimitedVocab(items []models.VocabItem, comma rune, fields []ExportField) ([]byte, error) {
	var buf bytes.Buffer
	writer := csv.NewWriter(&buf)
	writer.Comma = comma

	activeFields := defaultDelimitedFields
	if len(fields) > 0 {
		activeFields = fields
	}

	header := make([]string, 0, len(activeFields)+1)
	for _, f := range activeFields {
		switch f {
		case ExportFieldTerm:
			header = append(header, "Word")
		case ExportFieldTranslation:
			header = append(header, "Word Translation")
		case ExportFieldContext:
			header = append(header, "Sentence")
		case ExportFieldContextTranslation:
			header = append(header, "Sentence Translation")
		case ExportFieldDialect:
			header = append(header, "Dialect")
		case ExportFieldLevel:
			header = append(header, "Level")
		case ExportFieldVideo:
			header = append(header, "Video", "Timestamp")
		case ExportFieldStatus:
			header = append(header, "Status")
		case ExportFieldInDeck:
			header = append(header, "InDeck")
		}
	}
	if err := writer.Write(header); err != nil {
		return nil, err
	}

	for _, item := range items {
		videoLabel := item.VideoTitle
		if videoLabel == "" {
			videoLabel = item.VideoID
		}
		row := make([]string, 0, len(header))
		for _, f := range activeFields {
			switch f {
			case ExportFieldTerm:
				row = append(row, item.Term)
			case ExportFieldTranslation:
				row = append(row, item.Translation)
			case ExportFieldContext:
				row = append(row, item.Context)
			case ExportFieldContextTranslation:
				row = append(row, item.ContextTranslation)
			case ExportFieldDialect:
				row = append(row, formatDialectLabel(item.Dialect))
			case ExportFieldLevel:
				row = append(row, item.Level)
			case ExportFieldVideo:
				row = append(row, videoLabel, formatTimestamp(item.TimestampSec))
			case ExportFieldStatus:
				row = append(row, item.Status)
			case ExportFieldInDeck:
				row = append(row, strconv.FormatBool(item.InDeck))
			}
		}
		if err := writer.Write(row); err != nil {
			return nil, err
		}
	}

	writer.Flush()
	if err := writer.Error(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func formatAnkiVocab(items []models.VocabItem, cardFormat AnkiCardFormat, fields []ExportField) []byte {
	var buf bytes.Buffer
	buf.WriteString("#separator:tab\n")
	buf.WriteString("#html:false\n")
	if cardFormat == AnkiCardFormatCloze {
		buf.WriteString("#notetype:Cloze\n")
		buf.WriteString("#tags column:3\n")
	} else {
		buf.WriteString("#tags column:4\n")
	}

	selected, explicitFields := resolveExportFieldMap(fields, defaultAnkiFields)

	for _, item := range items {
		source := formatAnkiSourceMetadata(item, selected, explicitFields)
		tags := buildAnkiTagsForFields(item, selected, explicitFields)

		if cardFormat == AnkiCardFormatCloze {
			ctxVal := ""
			if selected[ExportFieldContext] {
				ctxVal = sanitizeAnkiField(item.Context)
			}
			translation := ""
			if selected[ExportFieldTranslation] {
				translation = sanitizeAnkiField(item.Translation)
			}
			text := BuildClozeText(sanitizeAnkiField(item.Term), ctxVal, translation)

			extraParts := make([]string, 0, 3)
			if translation != "" {
				extraParts = append(extraParts, translation)
			}
			if selected[ExportFieldContextTranslation] {
				if ctxTr := sanitizeAnkiField(item.ContextTranslation); ctxTr != "" {
					extraParts = append(extraParts, ctxTr)
				}
			}
			if source != "" {
				extraParts = append(extraParts, source)
			}
			buf.WriteString(fmt.Sprintf("%s\t%s\t%s\n", text, strings.Join(extraParts, " — "), tags))
			continue
		}

		front := ""
		if selected[ExportFieldTerm] {
			front = sanitizeAnkiField(item.Term)
		}
		backParts := make([]string, 0, 3)
		if selected[ExportFieldTranslation] {
			if tr := sanitizeAnkiField(item.Translation); tr != "" {
				backParts = append(backParts, tr)
			}
		}
		if selected[ExportFieldContext] {
			if ctx := sanitizeAnkiField(item.Context); ctx != "" {
				backParts = append(backParts, ctx)
			}
		}
		if selected[ExportFieldContextTranslation] {
			if ctxTr := sanitizeAnkiField(item.ContextTranslation); ctxTr != "" {
				backParts = append(backParts, ctxTr)
			}
		}
		buf.WriteString(fmt.Sprintf("%s\t%s\t%s\t%s\n", front, strings.Join(backParts, " — "), source, tags))
	}

	return buf.Bytes()
}

func buildAnkiTags(item models.VocabItem) string {
	tags := []string{"sapling"}
	switch strings.ToLower(item.Dialect) {
	case "nl":
		tags = append(tags, "dutch")
	case "fl":
		tags = append(tags, "flemish")
	}
	if lvl := strings.TrimSpace(item.Level); lvl != "" {
		tags = append(tags, strings.ReplaceAll(lvl, " ", "_"))
	}
	return strings.Join(tags, " ")
}

func sanitizeAnkiField(value string) string {
	replacer := strings.NewReplacer("\t", " ", "\r\n", " ", "\n", " ", "\r", " ")
	return strings.TrimSpace(replacer.Replace(value))
}

func formatDialectLabel(dialect string) string {
	switch strings.ToLower(strings.TrimSpace(dialect)) {
	case "nl":
		return "Dutch"
	case "fl":
		return "Flemish"
	default:
		return dialect
	}
}

func formatTimestamp(seconds int) string {
	if seconds < 0 {
		seconds = 0
	}
	hours := seconds / 3600
	minutes := (seconds % 3600) / 60
	secs := seconds % 60
	if hours > 0 {
		return fmt.Sprintf("%d:%02d:%02d", hours, minutes, secs)
	}
	return fmt.Sprintf("%d:%02d", minutes, secs)
}
