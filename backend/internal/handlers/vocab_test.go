package handlers

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sapling/internal/auth"
	"sapling/internal/models"
	"sapling/internal/srs"
	"sapling/internal/store"
	"strings"
	"testing"
	"time"
)

type memoryReviewStatsStore struct {
	byUser map[string]models.ReviewStats
}

func newMemoryReviewStatsStore() *memoryReviewStatsStore {
	return &memoryReviewStatsStore{byUser: make(map[string]models.ReviewStats)}
}

func (m *memoryReviewStatsStore) GetReviewStats(_ context.Context, userID string, now time.Time) (models.ReviewStats, error) {
	stats := m.byUser[userID]
	stats.UserID = userID
	store.NormalizeReviewStats(&stats, now)
	return stats, nil
}

func (m *memoryReviewStatsStore) RecordReview(_ context.Context, userID string, wasNewCard bool, now time.Time) (models.ReviewStats, error) {
	stats := m.byUser[userID]
	store.ApplyReviewStatsUpdate(&stats, userID, wasNewCard, now)
	m.byUser[userID] = stats
	return stats, nil
}

type memoryVocabStore struct {
	byUser map[string]map[string]models.VocabItem
}

func newMemoryVocabStore() *memoryVocabStore {
	return &memoryVocabStore{
		byUser: make(map[string]map[string]models.VocabItem),
	}
}

func (m *memoryVocabStore) ListVocab(_ context.Context, userID string, filter store.VocabFilter) ([]models.VocabItem, error) {
	items := []models.VocabItem{}
	for _, item := range m.byUser[userID] {
		if store.MatchesVocabFilter(item, filter) {
			items = append(items, item)
		}
	}
	store.SortVocabItems(items)
	return items, nil
}

func (m *memoryVocabStore) GetVocab(_ context.Context, userID, id string) (*models.VocabItem, error) {
	userMap := m.byUser[userID]
	item, ok := userMap[id]
	if !ok {
		return nil, store.ErrVocabNotFound
	}
	copyItem := item
	return &copyItem, nil
}

func (m *memoryVocabStore) SaveVocab(_ context.Context, item models.VocabItem) error {
	store.NormalizeVocabItem(&item)
	if err := store.ValidateVocabItem(item); err != nil {
		return err
	}
	if _, ok := m.byUser[item.UserID]; !ok {
		m.byUser[item.UserID] = make(map[string]models.VocabItem)
	}
	m.byUser[item.UserID][item.ID] = item
	return nil
}

func (m *memoryVocabStore) AddToDeck(_ context.Context, userID string, ids []string, updatedAt time.Time) ([]models.VocabItem, error) {
	userMap := m.byUser[userID]
	updated := []models.VocabItem{}
	seen := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		item, ok := userMap[id]
		if !ok {
			continue
		}
		item.InDeck = true
		item.UpdatedAt = updatedAt
		userMap[id] = item
		updated = append(updated, item)
	}
	store.SortVocabItems(updated)
	return updated, nil
}

func (m *memoryVocabStore) DeleteVocab(_ context.Context, userID, id string) error {
	userMap := m.byUser[userID]
	if _, ok := userMap[id]; !ok {
		return store.ErrVocabNotFound
	}
	delete(userMap, id)
	return nil
}

func newVocabTestMux(t *testing.T) (*http.ServeMux, *auth.SessionManager, *memoryVocabStore) {
	t.Helper()
	sessions := auth.NewSessionManager("vocab-test-secret")
	vocabStore := newMemoryVocabStore()
	videoStore := newMemoryVideoStore(
		models.YouTubeVideo{
			ID:      "ZjxhGCbznis",
			Title:   "CONDITIONAL Grammar | Street Interview",
			Dialect: "nl",
			Level:   "B1",
		},
		models.YouTubeVideo{
			ID:      "aU-BqBL7tZs",
			Title:   "Flemish Comprehension",
			Dialect: "fl",
			Level:   "A2",
		},
	)
	h := NewVocabHandler(vocabStore, videoStore, sessions)
	h.Stats = newMemoryReviewStatsStore()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/vocab", h.ListVocab)
	mux.HandleFunc("POST /api/vocab", h.CreateVocab)
	mux.HandleFunc("POST /api/vocab/deck", h.AddToDeck)
	mux.HandleFunc("GET /api/vocab/export", h.ExportVocab)
	mux.HandleFunc("POST /api/vocab/export", h.ExportVocabFromBody)
	mux.HandleFunc("PATCH /api/vocab/{id}", h.UpdateVocab)
	mux.HandleFunc("POST /api/vocab/{id}/review", h.ReviewVocab)
	mux.HandleFunc("DELETE /api/vocab/{id}", h.DeleteVocab)
	return mux, sessions, vocabStore
}

func authCookieForUser(t *testing.T, sessions *auth.SessionManager, userID string) *http.Cookie {
	t.Helper()
	token, err := sessions.Sign(userID)
	if err != nil {
		t.Fatalf("Sign failed: %v", err)
	}
	return &http.Cookie{
		Name:  auth.SessionCookieName,
		Value: token,
	}
}

func TestVocabEndpointsRequireAuth(t *testing.T) {
	mux, _, _ := newVocabTestMux(t)

	requests := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/vocab"},
		{http.MethodPost, "/api/vocab"},
		{http.MethodPost, "/api/vocab/deck"},
		{http.MethodGet, "/api/vocab/export?format=csv"},
		{http.MethodPatch, "/api/vocab/abc"},
		{http.MethodPost, "/api/vocab/abc/review"},
		{http.MethodDelete, "/api/vocab/abc"},
	}

	for _, tc := range requests {
		req := httptest.NewRequest(tc.method, tc.path, nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s expected 401, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestVocabCRUDFiltersDeckAndIsolation(t *testing.T) {
	mux, sessions, _ := newVocabTestMux(t)
	cookieA := authCookieForUser(t, sessions, "user-a")
	cookieB := authCookieForUser(t, sessions, "user-b")

	// 1. Create a vocab note (auto-enriches title, dialect, level from VideoStore)
	body := `{"videoId":"ZjxhGCbznis","term":"gezellig","translation":"cozy","context":"Het was heel gezellig.","contextTranslation":"It was very cozy.","timestampSec":74}`
	createReq := httptest.NewRequest(http.MethodPost, "/api/vocab", strings.NewReader(body))
	createReq.AddCookie(cookieA)
	createRec := httptest.NewRecorder()
	mux.ServeHTTP(createRec, createReq)

	if createRec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", createRec.Code, createRec.Body.String())
	}
	var createdResp struct {
		Item models.VocabItem `json:"item"`
	}
	if err := json.NewDecoder(createRec.Body).Decode(&createdResp); err != nil {
		t.Fatalf("decode create response: %v", err)
	}
	item := createdResp.Item
	if item.VideoTitle != "CONDITIONAL Grammar | Street Interview" || item.Dialect != "nl" || item.Level != "B1" {
		t.Fatalf("expected enriched video metadata, got %+v", item)
	}
	if item.Status != models.VocabStatusNew || item.InDeck {
		t.Fatalf("expected status=new and inDeck=false, got %+v", item)
	}

	// 2. Create a second Flemish note
	bodyFL := `{"videoId":"aU-BqBL7tZs","term":"amai","translation":"wow","context":"Amai, dat is mooi!","contextTranslation":"Wow, that is nice!","timestampSec":12}`
	reqFL := httptest.NewRequest(http.MethodPost, "/api/vocab", strings.NewReader(bodyFL))
	reqFL.AddCookie(cookieA)
	recFL := httptest.NewRecorder()
	mux.ServeHTTP(recFL, reqFL)
	if recFL.Code != http.StatusCreated {
		t.Fatalf("expected 201 for second item, got %d", recFL.Code)
	}

	// 3. Filter by dialect=nl
	listReq := httptest.NewRequest(http.MethodGet, "/api/vocab?dialect=nl", nil)
	listReq.AddCookie(cookieA)
	listRec := httptest.NewRecorder()
	mux.ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", listRec.Code)
	}
	var listResp struct {
		Items []models.VocabItem `json:"items"`
	}
	if err := json.NewDecoder(listRec.Body).Decode(&listResp); err != nil {
		t.Fatalf("decode list response: %v", err)
	}
	if len(listResp.Items) != 1 || listResp.Items[0].Term != "gezellig" {
		t.Fatalf("expected only dutch item, got %+v", listResp.Items)
	}

	// 4. Bulk add to Study Deck
	deckBody, _ := json.Marshal(map[string]any{"ids": []string{item.ID}})
	deckReq := httptest.NewRequest(http.MethodPost, "/api/vocab/deck", bytes.NewReader(deckBody))
	deckReq.AddCookie(cookieA)
	deckRec := httptest.NewRecorder()
	mux.ServeHTTP(deckRec, deckReq)
	if deckRec.Code != http.StatusOK {
		t.Fatalf("expected 200 from AddToDeck, got %d: %s", deckRec.Code, deckRec.Body.String())
	}

	// 5. Partial update (status -> known, contextTranslation)
	patchReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/"+item.ID, strings.NewReader(`{"status":"known","translation":"cozy, convivial","contextTranslation":"It really was cozy."}`))
	patchReq.AddCookie(cookieA)
	patchRec := httptest.NewRecorder()
	mux.ServeHTTP(patchRec, patchReq)
	if patchRec.Code != http.StatusOK {
		t.Fatalf("expected 200 from PATCH, got %d: %s", patchRec.Code, patchRec.Body.String())
	}
	var patchResp struct {
		Item models.VocabItem `json:"item"`
	}
	if err := json.NewDecoder(patchRec.Body).Decode(&patchResp); err != nil {
		t.Fatalf("decode patch response: %v", err)
	}
	if !patchResp.Item.InDeck || patchResp.Item.Status != models.VocabStatusKnown || patchResp.Item.Translation != "cozy, convivial" || patchResp.Item.ContextTranslation != "It really was cozy." {
		t.Fatalf("unexpected patched item: %+v", patchResp.Item)
	}

	// 6. User B cannot see, update, or delete User A's item
	otherListReq := httptest.NewRequest(http.MethodGet, "/api/vocab", nil)
	otherListReq.AddCookie(cookieB)
	otherListRec := httptest.NewRecorder()
	mux.ServeHTTP(otherListRec, otherListReq)
	var otherResp struct {
		Items []models.VocabItem `json:"items"`
	}
	_ = json.NewDecoder(otherListRec.Body).Decode(&otherResp)
	if len(otherResp.Items) != 0 {
		t.Fatalf("expected user-b to have 0 items, got %d", len(otherResp.Items))
	}

	otherDelReq := httptest.NewRequest(http.MethodDelete, "/api/vocab/"+item.ID, nil)
	otherDelReq.AddCookie(cookieB)
	otherDelRec := httptest.NewRecorder()
	mux.ServeHTTP(otherDelRec, otherDelReq)
	if otherDelRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 deleting another user's vocab, got %d", otherDelRec.Code)
	}

	// 7. User A deletes their item
	delReq := httptest.NewRequest(http.MethodDelete, "/api/vocab/"+item.ID, nil)
	delReq.AddCookie(cookieA)
	delRec := httptest.NewRecorder()
	mux.ServeHTTP(delRec, delReq)
	if delRec.Code != http.StatusOK {
		t.Fatalf("expected 200 deleting own vocab, got %d", delRec.Code)
	}
}

func TestVocabExportFormats(t *testing.T) {
	mux, sessions, vocabStore := newVocabTestMux(t)
	cookie := authCookieForUser(t, sessions, "user-export")

	now := time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)
	if err := vocabStore.SaveVocab(context.Background(), models.VocabItem{
		ID:                 "v-nl",
		UserID:             "user-export",
		VideoID:            "ZjxhGCbznis",
		VideoTitle:         "Street, Interview",
		Dialect:            "nl",
		Level:              "B1",
		Term:               "alstublieft",
		Translation:        "please",
		Context:            "Koffie, alstublieft",
		ContextTranslation: "Coffee, please",
		TimestampSec:       95,
		InDeck:             true,
		Status:             models.VocabStatusLearning,
		CreatedAt:          now,
		UpdatedAt:          now,
	}); err != nil {
		t.Fatalf("seed vocab: %v", err)
	}

	// CSV (default columns including Sentence Translation)
	csvReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=csv", nil)
	csvReq.AddCookie(cookie)
	csvRec := httptest.NewRecorder()
	mux.ServeHTTP(csvRec, csvReq)
	if csvRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for CSV, got %d", csvRec.Code)
	}
	if !strings.Contains(csvRec.Header().Get("Content-Type"), "text/csv") {
		t.Fatalf("unexpected CSV Content-Type: %q", csvRec.Header().Get("Content-Type"))
	}
	rows, err := csv.NewReader(bytes.NewReader(csvRec.Body.Bytes())).ReadAll()
	if err != nil || len(rows) != 2 {
		t.Fatalf("expected 2 CSV rows, got %d (err=%v)", len(rows), err)
	}
	if rows[1][0] != "alstublieft" || rows[1][3] != "Coffee, please" || rows[1][4] != "Dutch" || rows[1][7] != "1:35" {
		t.Fatalf("unexpected CSV row: %+v", rows[1])
	}

	// CSV with custom field selection
	filteredCSVReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=csv&fields=term,contextTranslation,dialect", nil)
	filteredCSVReq.AddCookie(cookie)
	filteredCSVRec := httptest.NewRecorder()
	mux.ServeHTTP(filteredCSVRec, filteredCSVReq)
	if filteredCSVRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for filtered CSV, got %d", filteredCSVRec.Code)
	}
	filteredRows, err := csv.NewReader(bytes.NewReader(filteredCSVRec.Body.Bytes())).ReadAll()
	if err != nil || len(filteredRows) != 2 {
		t.Fatalf("expected 2 filtered CSV rows, got %d (err=%v)", len(filteredRows), err)
	}
	if len(filteredRows[0]) != 3 || filteredRows[0][1] != "Sentence Translation" || filteredRows[1][1] != "Coffee, please" || filteredRows[1][2] != "Dutch" {
		t.Fatalf("unexpected filtered CSV rows: %+v", filteredRows)
	}

	// TSV
	tsvReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=tsv", nil)
	tsvReq.AddCookie(cookie)
	tsvRec := httptest.NewRecorder()
	mux.ServeHTTP(tsvRec, tsvReq)
	if tsvRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for TSV, got %d", tsvRec.Code)
	}
	if !strings.Contains(tsvRec.Body.String(), "alstublieft\tplease\t") {
		t.Fatalf("expected tab-separated output, got %q", tsvRec.Body.String())
	}

	// Anki
	ankiReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=anki", nil)
	ankiReq.AddCookie(cookie)
	ankiRec := httptest.NewRecorder()
	mux.ServeHTTP(ankiRec, ankiReq)
	if ankiRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Anki, got %d", ankiRec.Code)
	}
	ankiBody := ankiRec.Body.String()
	if !strings.HasPrefix(ankiBody, "#separator:tab\n#html:false\n#tags column:4\n") {
		t.Fatalf("missing Anki headers in %q", ankiBody)
	}
	if !strings.Contains(ankiBody, "alstublieft\tplease — Koffie, alstublieft — Coffee, please\tStreet, Interview @ 1:35\tsapling dutch B1\n") {
		t.Fatalf("unexpected Anki row in %q", ankiBody)
	}

	// Anki Cloze (.txt)
	ankiClozeReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=anki&cardFormat=cloze", nil)
	ankiClozeReq.AddCookie(cookie)
	ankiClozeRec := httptest.NewRecorder()
	mux.ServeHTTP(ankiClozeRec, ankiClozeReq)
	if ankiClozeRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for Anki cloze, got %d", ankiClozeRec.Code)
	}
	ankiClozeBody := ankiClozeRec.Body.String()
	if !strings.HasPrefix(ankiClozeBody, "#separator:tab\n#html:false\n#notetype:Cloze\n#tags column:3\n") {
		t.Fatalf("missing Anki Cloze headers in %q", ankiClozeBody)
	}
	if !strings.Contains(ankiClozeBody, "Koffie, {{c1::alstublieft}}\tplease — Coffee, please — Street, Interview @ 1:35\tsapling dutch B1\n") {
		t.Fatalf("unexpected Anki Cloze row in %q", ankiClozeBody)
	}

	// Anki (.txt) with custom field selection (only term + contextTranslation + dialect)
	ankiFieldsReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=anki&fields=term,contextTranslation,dialect", nil)
	ankiFieldsReq.AddCookie(cookie)
	ankiFieldsRec := httptest.NewRecorder()
	mux.ServeHTTP(ankiFieldsRec, ankiFieldsReq)
	if ankiFieldsRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for filtered Anki, got %d", ankiFieldsRec.Code)
	}
	if !strings.Contains(ankiFieldsRec.Body.String(), "alstublieft\tCoffee, please\tDutch\tsapling dutch\n") {
		t.Fatalf("unexpected filtered Anki row in %q", ankiFieldsRec.Body.String())
	}

	// Invalid format
	badReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=xml", nil)
	badReq.AddCookie(cookie)
	badRec := httptest.NewRecorder()
	mux.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid export format, got %d", badRec.Code)
	}

	// Invalid fields
	badFieldsReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=csv&fields=nonexistent", nil)
	badFieldsReq.AddCookie(cookie)
	badFieldsRec := httptest.NewRecorder()
	mux.ServeHTTP(badFieldsRec, badFieldsReq)
	if badFieldsRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid export fields, got %d", badFieldsRec.Code)
	}

	// Invalid cardFormat
	badCardReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=anki&cardFormat=unknown", nil)
	badCardReq.AddCookie(cookie)
	badCardRec := httptest.NewRecorder()
	mux.ServeHTTP(badCardRec, badCardReq)
	if badCardRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid cardFormat, got %d", badCardRec.Code)
	}

	// GET .apkg
	apkgReq := httptest.NewRequest(http.MethodGet, "/api/vocab/export?format=apkg", nil)
	apkgReq.AddCookie(cookie)
	apkgRec := httptest.NewRecorder()
	mux.ServeHTTP(apkgRec, apkgReq)
	if apkgRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for apkg GET, got %d: %s", apkgRec.Code, apkgRec.Body.String())
	}
	if !bytes.HasPrefix(apkgRec.Body.Bytes(), []byte("PK")) {
		t.Fatalf("expected ZIP signature PK in .apkg response")
	}

	// POST .apkg Cloze (works for guest / selected items)
	postBody := `{"format":"apkg","cardFormat":"cloze","deckName":"Custom Deck","items":[{"id":"x1","videoId":"ZjxhGCbznis","dialect":"nl","level":"B1","term":"fiets","translation":"bicycle","context":"Ik heb een fiets.","timestampSec":10}]}`
	postReq := httptest.NewRequest(http.MethodPost, "/api/vocab/export", strings.NewReader(postBody))
	postRec := httptest.NewRecorder()
	mux.ServeHTTP(postRec, postReq)
	if postRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for apkg POST, got %d: %s", postRec.Code, postRec.Body.String())
	}
	if !bytes.HasPrefix(postRec.Body.Bytes(), []byte("PK")) {
		t.Fatalf("expected ZIP signature PK in POST .apkg response")
	}
}

func TestVocabReviewSM2FlowAndDueQueue(t *testing.T) {
	mux, sessions, vocabStore := newVocabTestMux(t)
	cookieA := authCookieForUser(t, sessions, "user-srs-a")
	cookieB := authCookieForUser(t, sessions, "user-srs-b")

	now := time.Now().UTC()
	futureDue := now.Add(48 * time.Hour)
	pastDue := now.Add(-1 * time.Hour)

	seedItems := []models.VocabItem{
		{
			ID: "srs-new", UserID: "user-srs-a", VideoID: "ZjxhGCbznis",
			Term: "gezellig", Translation: "cozy", Status: models.VocabStatusNew,
			CardState: models.CardStateNew, InDeck: true, CreatedAt: now.Add(-3 * time.Hour), UpdatedAt: now,
		},
		{
			ID: "srs-due-review", UserID: "user-srs-a", VideoID: "ZjxhGCbznis",
			Term: "fiets", Translation: "bicycle", Status: models.VocabStatusKnown,
			CardState: models.CardStateReview, IntervalDays: 4, EaseFactor: 2.5, DueAt: &pastDue,
			InDeck: true, CreatedAt: now.Add(-2 * time.Hour), UpdatedAt: now,
		},
		{
			ID: "srs-future", UserID: "user-srs-a", VideoID: "ZjxhGCbznis",
			Term: "trein", Translation: "train", Status: models.VocabStatusKnown,
			CardState: models.CardStateReview, IntervalDays: 10, EaseFactor: 2.5, DueAt: &futureDue,
			InDeck: true, CreatedAt: now.Add(-1 * time.Hour), UpdatedAt: now,
		},
	}
	for _, it := range seedItems {
		if err := vocabStore.SaveVocab(context.Background(), it); err != nil {
			t.Fatalf("seed vocab: %v", err)
		}
	}

	// 1. GET /api/vocab?dueOnly=true returns only due items sorted + queueCounts + ratingPreviews
	dueReq := httptest.NewRequest(http.MethodGet, "/api/vocab?dueOnly=true", nil)
	dueReq.AddCookie(cookieA)
	dueRec := httptest.NewRecorder()
	mux.ServeHTTP(dueRec, dueReq)
	if dueRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", dueRec.Code, dueRec.Body.String())
	}

	var dueResp struct {
		Items          []models.VocabItem           `json:"items"`
		QueueCounts    srs.DueQueueCounts           `json:"queueCounts"`
		RatingPreviews map[string]map[string]string `json:"ratingPreviews"`
		ReviewStats    models.ReviewStats           `json:"reviewStats"`
	}
	if err := json.NewDecoder(dueRec.Body).Decode(&dueResp); err != nil {
		t.Fatalf("decode due queue: %v", err)
	}
	if len(dueResp.Items) != 2 || dueResp.Items[0].ID != "srs-due-review" || dueResp.Items[1].ID != "srs-new" {
		t.Fatalf("expected due review before new item, got %+v", dueResp.Items)
	}
	if dueResp.QueueCounts.New != 1 || dueResp.QueueCounts.Review != 1 || dueResp.QueueCounts.TotalDue != 2 {
		t.Fatalf("unexpected queueCounts: %+v", dueResp.QueueCounts)
	}
	if dueResp.RatingPreviews["srs-new"]["easy"] != "4d" {
		t.Fatalf("expected easy preview '4d' for new card, got %+v", dueResp.RatingPreviews["srs-new"])
	}

	// 2. Invalid rating -> 400; another user -> 404
	badReq := httptest.NewRequest(http.MethodPost, "/api/vocab/srs-new/review", strings.NewReader(`{"rating":"skip"}`))
	badReq.AddCookie(cookieA)
	badRec := httptest.NewRecorder()
	mux.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid rating, got %d", badRec.Code)
	}

	otherReq := httptest.NewRequest(http.MethodPost, "/api/vocab/srs-new/review", strings.NewReader(`{"rating":"good"}`))
	otherReq.AddCookie(cookieB)
	otherRec := httptest.NewRecorder()
	mux.ServeHTTP(otherRec, otherReq)
	if otherRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 reviewing another user's card, got %d", otherRec.Code)
	}

	// 3. Review srs-new with 'good' -> learning step 1 (10m) + reviewStats updated
	revReq1 := httptest.NewRequest(http.MethodPost, "/api/vocab/srs-new/review", strings.NewReader(`{"rating":"good"}`))
	revReq1.AddCookie(cookieA)
	revRec1 := httptest.NewRecorder()
	mux.ServeHTTP(revRec1, revReq1)
	if revRec1.Code != http.StatusOK {
		t.Fatalf("expected 200 reviewing card, got %d: %s", revRec1.Code, revRec1.Body.String())
	}

	var revResp struct {
		Item          models.VocabItem  `json:"item"`
		Rating        string            `json:"rating"`
		IntervalLabel string            `json:"intervalLabel"`
		NextPreviews  map[string]string `json:"nextPreviews"`
		ReviewStats   models.ReviewStats `json:"reviewStats"`
	}
	if err := json.NewDecoder(revRec1.Body).Decode(&revResp); err != nil {
		t.Fatalf("decode review response: %v", err)
	}
	if revResp.Item.CardState != models.CardStateLearning || revResp.IntervalLabel != "10m" {
		t.Fatalf("unexpected first review outcome: %+v", revResp)
	}
	if revResp.ReviewStats.TotalReviews != 1 || revResp.ReviewStats.TodayReviews != 1 || revResp.ReviewStats.TodayNew != 1 || revResp.ReviewStats.CurrentStreak != 1 {
		t.Fatalf("unexpected review stats: %+v", revResp.ReviewStats)
	}

	// 4. Review srs-new with 'good' again -> graduates to review (1d) and leaves dueOnly queue
	revReq2 := httptest.NewRequest(http.MethodPost, "/api/vocab/srs-new/review", strings.NewReader(`{"rating":"good"}`))
	revReq2.AddCookie(cookieA)
	revRec2 := httptest.NewRecorder()
	mux.ServeHTTP(revRec2, revReq2)
	if revRec2.Code != http.StatusOK {
		t.Fatalf("expected 200 graduating card, got %d", revRec2.Code)
	}
	if err := json.NewDecoder(revRec2.Body).Decode(&revResp); err != nil {
		t.Fatalf("decode graduate response: %v", err)
	}
	if revResp.Item.CardState != models.CardStateReview || revResp.IntervalLabel != "1d" || revResp.ReviewStats.TotalReviews != 2 || revResp.ReviewStats.TodayNew != 1 {
		t.Fatalf("unexpected graduated review outcome: %+v", revResp)
	}

	dueAfterReq := httptest.NewRequest(http.MethodGet, "/api/vocab?dueOnly=true", nil)
	dueAfterReq.AddCookie(cookieA)
	dueAfterRec := httptest.NewRecorder()
	mux.ServeHTTP(dueAfterRec, dueAfterReq)
	var afterResp struct {
		Items []models.VocabItem `json:"items"`
	}
	_ = json.NewDecoder(dueAfterRec.Body).Decode(&afterResp)
	if len(afterResp.Items) != 1 || afterResp.Items[0].ID != "srs-due-review" {
		t.Fatalf("expected graduated card no longer due now, got %+v", afterResp.Items)
	}
}

func TestVocabCreateAndPatchValidationEnforcement(t *testing.T) {
	mux, sessions, vocabStore := newVocabTestMux(t)
	cookie := authCookieForUser(t, sessions, "user-val")

	// 1. POST missing required fields returns 400 with fieldErrors
	createCases := []struct {
		name         string
		body         string
		wantMissing  []string
	}{
		{
			name:        "missing all text fields",
			body:        `{"videoId":"ZjxhGCbznis","term":" ","translation":"","context":"","contextTranslation":""}`,
			wantMissing: []string{"term", "translation", "context", "contextTranslation"},
		},
		{
			name:        "missing context and contextTranslation",
			body:        `{"videoId":"ZjxhGCbznis","term":"gezellig","translation":"cozy"}`,
			wantMissing: []string{"context", "contextTranslation"},
		},
		{
			name:        "missing translation",
			body:        `{"videoId":"ZjxhGCbznis","term":"gezellig","context":"Het was gezellig.","contextTranslation":"It was cozy."}`,
			wantMissing: []string{"translation"},
		},
	}

	for _, tc := range createCases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/vocab", strings.NewReader(tc.body))
			req.AddCookie(cookie)
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
			}
			var errResp struct {
				Error       string            `json:"error"`
				FieldErrors map[string]string `json:"fieldErrors"`
			}
			if err := json.NewDecoder(rec.Body).Decode(&errResp); err != nil {
				t.Fatalf("decode validation error: %v", err)
			}
			if errResp.Error == "" {
				t.Fatalf("expected non-empty error summary")
			}
			for _, field := range tc.wantMissing {
				if errResp.FieldErrors[field] == "" {
					t.Fatalf("expected fieldErrors[%q] to be set, got %+v", field, errResp.FieldErrors)
				}
			}
		})
	}

	// 2. Valid POST creates item
	okReq := httptest.NewRequest(
		http.MethodPost,
		"/api/vocab",
		strings.NewReader(`{"videoId":"ZjxhGCbznis","term":"gezellig","translation":"cozy","context":"Het was heel gezellig.","contextTranslation":"It was very cozy.","timestampSec":74}`),
	)
	okReq.AddCookie(cookie)
	okRec := httptest.NewRecorder()
	mux.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for valid POST, got %d: %s", okRec.Code, okRec.Body.String())
	}
	var okResp struct {
		Item models.VocabItem `json:"item"`
	}
	_ = json.NewDecoder(okRec.Body).Decode(&okResp)

	// 3. PATCH attempting to clear required fields returns 400 with fieldErrors
	clearReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/vocab/"+okResp.Item.ID,
		strings.NewReader(`{"context":"   ","contextTranslation":""}`),
	)
	clearReq.AddCookie(cookie)
	clearRec := httptest.NewRecorder()
	mux.ServeHTTP(clearRec, clearReq)
	if clearRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when clearing context/contextTranslation, got %d: %s", clearRec.Code, clearRec.Body.String())
	}
	var clearErr struct {
		FieldErrors map[string]string `json:"fieldErrors"`
	}
	_ = json.NewDecoder(clearRec.Body).Decode(&clearErr)
	if clearErr.FieldErrors["context"] == "" || clearErr.FieldErrors["contextTranslation"] == "" {
		t.Fatalf("expected fieldErrors for cleared fields, got %+v", clearErr.FieldErrors)
	}

	// 4. Legacy items without context still allow status/deck toggles via PATCH
	now := time.Now().UTC()
	if err := vocabStore.SaveVocab(context.Background(), models.VocabItem{
		ID:          "legacy-note",
		UserID:      "user-val",
		VideoID:     "ZjxhGCbznis",
		Term:        "fiets",
		Translation: "bike",
		Status:      models.VocabStatusNew,
		CreatedAt:   now,
		UpdatedAt:   now,
	}); err != nil {
		t.Fatalf("seed legacy note: %v", err)
	}
	statusReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/legacy-note", strings.NewReader(`{"status":"learning","inDeck":true}`))
	statusReq.AddCookie(cookie)
	statusRec := httptest.NewRecorder()
	mux.ServeHTTP(statusRec, statusReq)
	if statusRec.Code != http.StatusOK {
		t.Fatalf("expected 200 toggling status/deck on legacy note, got %d: %s", statusRec.Code, statusRec.Body.String())
	}
}

func TestVocabCategoriesSuspendBuryAndFilter(t *testing.T) {
	mux, sessions, vocabStore := newVocabTestMux(t)
	cookie := authCookieForUser(t, sessions, "user-cats")

	now := time.Now().UTC()
	seed := []models.VocabItem{
		{
			ID: "cat-new", UserID: "user-cats", VideoID: "ZjxhGCbznis",
			Term: "huis", Translation: "house", Context: "Dit is mijn huis.", ContextTranslation: "This is my house.",
			CardState: models.CardStateNew, Status: models.VocabStatusNew, CreatedAt: now, UpdatedAt: now,
		},
		{
			ID: "cat-young", UserID: "user-cats", VideoID: "ZjxhGCbznis",
			Term: "fiets", Translation: "bike", Context: "Ik pak de fiets.", ContextTranslation: "I take the bike.",
			CardState: models.CardStateReview, IntervalDays: 7, Status: models.VocabStatusKnown, CreatedAt: now, UpdatedAt: now,
		},
		{
			ID: "cat-mature", UserID: "user-cats", VideoID: "ZjxhGCbznis",
			Term: "trein", Translation: "train", Context: "De trein vertrekt.", ContextTranslation: "The train departs.",
			CardState: models.CardStateReview, IntervalDays: 30, Status: models.VocabStatusKnown, CreatedAt: now, UpdatedAt: now,
		},
	}
	for _, it := range seed {
		if err := vocabStore.SaveVocab(context.Background(), it); err != nil {
			t.Fatalf("seed vocab: %v", err)
		}
	}

	// Suspend cat-mature and bury cat-new via PATCH
	suspReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/cat-mature", strings.NewReader(`{"suspended":true}`))
	suspReq.AddCookie(cookie)
	suspRec := httptest.NewRecorder()
	mux.ServeHTTP(suspRec, suspReq)
	if suspRec.Code != http.StatusOK {
		t.Fatalf("expected 200 suspending card, got %d: %s", suspRec.Code, suspRec.Body.String())
	}

	buryReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/cat-new", strings.NewReader(`{"buried":true}`))
	buryReq.AddCookie(cookie)
	buryRec := httptest.NewRecorder()
	mux.ServeHTTP(buryRec, buryReq)
	if buryRec.Code != http.StatusOK {
		t.Fatalf("expected 200 burying card, got %d: %s", buryRec.Code, buryRec.Body.String())
	}

	// List all -> categoryCounts reports 1 young, 1 suspended, 1 buried
	listReq := httptest.NewRequest(http.MethodGet, "/api/vocab", nil)
	listReq.AddCookie(cookie)
	listRec := httptest.NewRecorder()
	mux.ServeHTTP(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("expected 200 listing vocab, got %d", listRec.Code)
	}
	var listResp struct {
		Items          []models.VocabItem `json:"items"`
		CategoryCounts srs.CategoryCounts `json:"categoryCounts"`
	}
	if err := json.NewDecoder(listRec.Body).Decode(&listResp); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	if listResp.CategoryCounts.Young != 1 || listResp.CategoryCounts.Suspended != 1 || listResp.CategoryCounts.Buried != 1 || listResp.CategoryCounts.Total != 3 {
		t.Fatalf("unexpected categoryCounts: %+v", listResp.CategoryCounts)
	}

	// Filter ?category=suspended returns only cat-mature; invalid category -> 400
	catReq := httptest.NewRequest(http.MethodGet, "/api/vocab?category=suspended", nil)
	catReq.AddCookie(cookie)
	catRec := httptest.NewRecorder()
	mux.ServeHTTP(catRec, catReq)
	if catRec.Code != http.StatusOK {
		t.Fatalf("expected 200 filtering category=suspended, got %d", catRec.Code)
	}
	var catResp struct {
		Items []models.VocabItem `json:"items"`
	}
	_ = json.NewDecoder(catRec.Body).Decode(&catResp)
	if len(catResp.Items) != 1 || catResp.Items[0].ID != "cat-mature" {
		t.Fatalf("expected only cat-mature for category=suspended, got %+v", catResp.Items)
	}

	badCatReq := httptest.NewRequest(http.MethodGet, "/api/vocab?category=archived", nil)
	badCatReq.AddCookie(cookie)
	badCatRec := httptest.NewRecorder()
	mux.ServeHTTP(badCatRec, badCatReq)
	if badCatRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid category, got %d", badCatRec.Code)
	}

	// dueOnly excludes suspended and buried cards
	dueReq := httptest.NewRequest(http.MethodGet, "/api/vocab?dueOnly=true", nil)
	dueReq.AddCookie(cookie)
	dueRec := httptest.NewRecorder()
	mux.ServeHTTP(dueRec, dueReq)
	var dueResp struct {
		Items []models.VocabItem `json:"items"`
	}
	_ = json.NewDecoder(dueRec.Body).Decode(&dueResp)
	if len(dueResp.Items) != 1 || dueResp.Items[0].ID != "cat-young" {
		t.Fatalf("expected only cat-young due, got %+v", dueResp.Items)
	}

	// Unbury cat-new and unsuspend cat-mature
	unburyReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/cat-new", strings.NewReader(`{"buried":false}`))
	unburyReq.AddCookie(cookie)
	unburyRec := httptest.NewRecorder()
	mux.ServeHTTP(unburyRec, unburyReq)
	if unburyRec.Code != http.StatusOK {
		t.Fatalf("expected 200 unburying card, got %d", unburyRec.Code)
	}

	unsuspReq := httptest.NewRequest(http.MethodPatch, "/api/vocab/cat-mature", strings.NewReader(`{"suspended":false}`))
	unsuspReq.AddCookie(cookie)
	unsuspRec := httptest.NewRecorder()
	mux.ServeHTTP(unsuspRec, unsuspReq)
	if unsuspRec.Code != http.StatusOK {
		t.Fatalf("expected 200 unsuspending card, got %d", unsuspRec.Code)
	}

	catMatReq := httptest.NewRequest(http.MethodGet, "/api/vocab?category=mature", nil)
	catMatReq.AddCookie(cookie)
	catMatRec := httptest.NewRecorder()
	mux.ServeHTTP(catMatRec, catMatReq)
	var catMatResp struct {
		Items []models.VocabItem `json:"items"`
	}
	_ = json.NewDecoder(catMatRec.Body).Decode(&catMatResp)
	if len(catMatResp.Items) != 1 || catMatResp.Items[0].ID != "cat-mature" {
		t.Fatalf("expected unsuspended card back in mature category, got %+v", catMatResp.Items)
	}
}
