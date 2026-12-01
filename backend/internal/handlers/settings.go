package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"sapling/internal/auth"
	"sapling/internal/store"
	"time"
)

// SettingsHandler serves authenticated GET and PATCH /api/settings endpoints.
type SettingsHandler struct {
	Store    store.SettingsStore
	Sessions *auth.SessionManager
}

// NewSettingsHandler constructs a SettingsHandler with its backing store and session manager.
func NewSettingsHandler(settingsStore store.SettingsStore, sessions *auth.SessionManager) *SettingsHandler {
	return &SettingsHandler{
		Store:    settingsStore,
		Sessions: sessions,
	}
}

type patchSettingsRequest struct {
	DefaultCardMode  *string `json:"defaultCardMode"`
	ClozeFrontHint   *string `json:"clozeFrontHint"`
	DailyNewLimit    *int    `json:"dailyNewLimit"`
	DailyReviewLimit *int    `json:"dailyReviewLimit"`
	PauseWhileTyping *bool   `json:"pauseWhileTyping"`
}

// GetSettings returns the authenticated user's study preferences (or baseline defaults).
func (h *SettingsHandler) GetSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireSessionUserID(w, r, h.Sessions)
	if !ok {
		return
	}
	if h.Store == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Settings store not configured"})
		return
	}

	settings, err := h.Store.GetSettings(r.Context(), userID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to fetch settings"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"settings": settings})
}

// PatchSettings updates one or more study preferences for the authenticated user.
func (h *SettingsHandler) PatchSettings(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireSessionUserID(w, r, h.Sessions)
	if !ok {
		return
	}
	if h.Store == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Settings store not configured"})
		return
	}

	var req patchSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	updated, err := h.Store.PatchSettings(r.Context(), userID, store.SettingsPatch{
		DefaultCardMode:  req.DefaultCardMode,
		ClozeFrontHint:   req.ClozeFrontHint,
		DailyNewLimit:    req.DailyNewLimit,
		DailyReviewLimit: req.DailyReviewLimit,
		PauseWhileTyping: req.PauseWhileTyping,
	}, time.Now().UTC())
	if err != nil {
		if errors.Is(err, store.ErrInvalidSettings) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid study setting values"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to save settings"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"settings": updated})
}
