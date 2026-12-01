package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sapling/internal/auth"
	"sapling/internal/models"
	"sapling/internal/store"
	"testing"
	"time"
)

type memorySettingsStore struct {
	byUser map[string]models.UserSettings
}

func newMemorySettingsStore() *memorySettingsStore {
	return &memorySettingsStore{byUser: make(map[string]models.UserSettings)}
}

func (m *memorySettingsStore) GetSettings(_ context.Context, userID string) (models.UserSettings, error) {
	if settings, ok := m.byUser[userID]; ok {
		store.NormalizeUserSettings(&settings, userID)
		return settings, nil
	}
	return models.DefaultUserSettings(userID), nil
}

func (m *memorySettingsStore) PatchSettings(_ context.Context, userID string, patch store.SettingsPatch, now time.Time) (models.UserSettings, error) {
	settings, ok := m.byUser[userID]
	if !ok {
		settings = models.DefaultUserSettings(userID)
	}
	if err := store.ApplySettingsPatch(&settings, patch, now); err != nil {
		return models.UserSettings{}, err
	}
	m.byUser[userID] = settings
	return settings, nil
}

func TestSettingsEndpointsRequireAuth(t *testing.T) {
	sm := auth.NewSessionManager("test-secret")
	handler := NewSettingsHandler(newMemorySettingsStore(), sm)

	for _, tc := range []struct {
		method string
		body   string
	}{
		{method: http.MethodGet},
		{method: http.MethodPatch, body: `{"defaultCardMode":"basic"}`},
	} {
		req := httptest.NewRequest(tc.method, "/api/settings", bytes.NewBufferString(tc.body))
		rec := httptest.NewRecorder()
		if tc.method == http.MethodGet {
			handler.GetSettings(rec, req)
		} else {
			handler.PatchSettings(rec, req)
		}
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s /api/settings returned %d, want 401", tc.method, rec.Code)
		}
	}
}

func TestGetAndPatchSettingsPersistenceAndIsolation(t *testing.T) {
	sm := auth.NewSessionManager("test-secret")
	settingsStore := newMemorySettingsStore()
	handler := NewSettingsHandler(settingsStore, sm)

	cookieA := authCookieForUser(t, sm, "user-a")
	cookieB := authCookieForUser(t, sm, "user-b")

	// Default fetch for user-a.
	getReq := httptest.NewRequest(http.MethodGet, "/api/settings", nil)
	getReq.AddCookie(cookieA)
	getRec := httptest.NewRecorder()
	handler.GetSettings(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET /api/settings returned %d: %s", getRec.Code, getRec.Body.String())
	}

	var getPayload struct {
		Settings models.UserSettings `json:"settings"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &getPayload); err != nil {
		t.Fatalf("unmarshal GET response: %v", err)
	}
	if getPayload.Settings.DefaultCardMode != models.CardModeCloze ||
		getPayload.Settings.ClozeFrontHint != models.ClozeHintSentenceTranslation ||
		getPayload.Settings.DailyNewLimit != models.DefaultDailyNewLimit ||
		!getPayload.Settings.PauseWhileTyping {
		t.Fatalf("unexpected default settings: %+v", getPayload.Settings)
	}

	// Partial PATCH for user-a.
	patchReq := httptest.NewRequest(
		http.MethodPatch,
		"/api/settings",
		bytes.NewBufferString(`{"defaultCardMode":"basic","clozeFrontHint":"blank_only","dailyNewLimit":15,"pauseWhileTyping":false}`),
	)
	patchReq.AddCookie(cookieA)
	patchRec := httptest.NewRecorder()
	handler.PatchSettings(patchRec, patchReq)
	if patchRec.Code != http.StatusOK {
		t.Fatalf("PATCH /api/settings returned %d: %s", patchRec.Code, patchRec.Body.String())
	}

	var patchPayload struct {
		Settings models.UserSettings `json:"settings"`
	}
	if err := json.Unmarshal(patchRec.Body.Bytes(), &patchPayload); err != nil {
		t.Fatalf("unmarshal PATCH response: %v", err)
	}
	if patchPayload.Settings.DefaultCardMode != models.CardModeBasic ||
		patchPayload.Settings.ClozeFrontHint != models.ClozeHintBlankOnly ||
		patchPayload.Settings.DailyNewLimit != 15 ||
		patchPayload.Settings.DailyReviewLimit != models.DefaultDailyReviewLimit ||
		patchPayload.Settings.PauseWhileTyping {
		t.Fatalf("unexpected updated settings: %+v", patchPayload.Settings)
	}

	// User-b still sees clean defaults (isolated).
	getReqB := httptest.NewRequest(http.MethodGet, "/api/settings", nil)
	getReqB.AddCookie(cookieB)
	getRecB := httptest.NewRecorder()
	handler.GetSettings(getRecB, getReqB)
	if getRecB.Code != http.StatusOK {
		t.Fatalf("GET /api/settings user-b returned %d", getRecB.Code)
	}
	var payloadB struct {
		Settings models.UserSettings `json:"settings"`
	}
	if err := json.Unmarshal(getRecB.Body.Bytes(), &payloadB); err != nil {
		t.Fatalf("unmarshal user-b response: %v", err)
	}
	if payloadB.Settings.DefaultCardMode != models.CardModeCloze || !payloadB.Settings.PauseWhileTyping {
		t.Fatalf("user-b settings contaminated: %+v", payloadB.Settings)
	}

	// Reject invalid field values cleanly.
	badReq := httptest.NewRequest(http.MethodPatch, "/api/settings", bytes.NewBufferString(`{"dailyNewLimit":-1}`))
	badReq.AddCookie(cookieA)
	badRec := httptest.NewRecorder()
	handler.PatchSettings(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("invalid PATCH returned %d, want 400", badRec.Code)
	}
}
