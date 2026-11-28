package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"sapling/internal/models"
	"sapling/internal/store"
	"strings"
	"time"
)

// VideoHandler serves HTTP endpoints for managing and fetching Sapling videos.
type VideoHandler struct {
	Store   store.VideoStore
	YouTube *YouTubeClient
}

// NewVideoHandler constructs a VideoHandler backed by the given VideoStore and YouTubeClient.
func NewVideoHandler(videoStore store.VideoStore, ytClient *YouTubeClient) *VideoHandler {
	return &VideoHandler{
		Store:   videoStore,
		YouTube: ytClient,
	}
}

type addVideoRequest struct {
	URL     string   `json:"url"`
	ID      string   `json:"id"`
	Level   string   `json:"level"`
	Dialect string   `json:"dialect"`
	Tags    []string `json:"tags"`
}

var defaultStarterVideos = []models.YouTubeVideo{
	{ID: "ZjxhGCbznis", Level: "B1", Dialect: "nl", Tags: []string{"Conversation"}},
	{ID: "aU-BqBL7tZs", Level: "A2", Dialect: "fl", Tags: []string{"Comprehension"}},
	{ID: "TL7oWQ97h58", Level: "A1", Dialect: "nl", Tags: []string{"Comprehension"}},
	{ID: "8jh6P_NCY9c", Level: "A1", Dialect: "nl", Tags: []string{"Slow Dutch", "Comprehension"}},
	{ID: "nFvlJ2J0_o4", Level: "A1", Dialect: "nl", Tags: []string{"Super Easy Dutch", "Conversation"}},
	{ID: "IZhv43hKpdc", Level: "A1", Dialect: "nl", Tags: []string{"Super Easy Dutch", "Conversation"}},
	{ID: "jSyrqH_MMOM", Level: "A1", Dialect: "nl", Tags: []string{"Super Easy Dutch", "Vocabulary"}},
	{ID: "NDtl3PVSKnA", Level: "A1", Dialect: "nl", Tags: []string{"Slow Dutch", "Comprehension"}},
	{ID: "ysGtxS3fnXg", Level: "A1", Dialect: "nl", Tags: []string{"Slow Dutch", "Comprehension"}},
	{ID: "K_sj9tkCRFM", Level: "A2", Dialect: "nl", Tags: []string{"Slow Dutch", "Vocabulary"}},
	{ID: "_IRzJ-Tw0D0", Level: "A2", Dialect: "nl", Tags: []string{"Slow Dutch", "Comprehension"}},
	{ID: "-jzFGbZmuLM", Level: "A2", Dialect: "nl", Tags: []string{"Slow Dutch", "Conversation"}},
	{ID: "8S0a12nUUFw", Level: "A2", Dialect: "nl", Tags: []string{"Slow Dutch", "Culture"}},
	{ID: "iA61Z0BAI90", Level: "A2", Dialect: "nl", Tags: []string{"Slow Dutch", "Conversation"}},
	{ID: "PdiWnHtDIJc", Level: "A2", Dialect: "nl", Tags: []string{"Grammar", "Explanation"}},
	{ID: "zrZ4CsvJXyQ", Level: "B1", Dialect: "nl", Tags: []string{"Conversation", "Vocabulary"}},
	{ID: "IoTEYzkKF0M", Level: "B1", Dialect: "nl", Tags: []string{"Street Interview", "Vocabulary"}},
	{ID: "cKEUKPsfBU4", Level: "B1", Dialect: "nl", Tags: []string{"Street Interview", "Culture"}},
}

// SeedDefaultsIfEmpty populates Firestore with the starter videos when the collection is empty.
func SeedDefaultsIfEmpty(ctx context.Context, h *VideoHandler) error {
	existing, err := h.Store.ListVideos(ctx)
	if err != nil {
		return err
	}
	if len(existing) > 0 {
		return nil
	}

	now := time.Now().UTC()
	ids := make([]string, len(defaultStarterVideos))
	for i, v := range defaultStarterVideos {
		ids[i] = v.ID
	}

	var ytByID map[string]models.YouTubeVideo
	if h.YouTube != nil && h.YouTube.APIKey != "" {
		ytByID, err = h.YouTube.FetchByIDs(ctx, ids)
		if err != nil {
			log.Printf("Warning: failed to prefetch YouTube metadata while seeding defaults: %v", err)
		}
	}

	for i, starter := range defaultStarterVideos {
		starter.CreatedAt = now.Add(time.Duration(i) * time.Millisecond)
		if starter.URL == "" {
			starter.URL = "https://www.youtube.com/watch?v=" + starter.ID
		}
		if yt, ok := ytByID[starter.ID]; ok {
			starter = MergeYouTubeMetadata(starter, yt)
		}
		if err := h.Store.SaveVideo(ctx, starter); err != nil {
			return err
		}
	}

	log.Printf("Seeded %d starter videos into Firestore", len(defaultStarterVideos))
	return nil
}

// GetVideos returns all stored videos, reading cached metadata from Firestore
// and lazily hydrating any entries missing metadata (or when ?refresh=true).
func (h *VideoHandler) GetVideos(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	videos, err := h.Store.ListVideos(ctx)
	if err != nil {
		http.Error(w, "Failed to load videos", http.StatusInternalServerError)
		return
	}

	refresh := r.URL.Query().Get("refresh") == "true"
	var missingIDs []string
	for _, v := range videos {
		if refresh || v.Title == "" {
			missingIDs = append(missingIDs, v.ID)
		}
	}

	if len(missingIDs) > 0 && h.YouTube != nil {
		ytByID, err := h.YouTube.FetchByIDs(ctx, missingIDs)
		if err != nil {
			// If all videos were missing metadata (nothing cached yet), fail loudly;
			// if refreshing existing cached entries, serve cached data gracefully.
			if len(missingIDs) == len(videos) && !refresh {
				http.Error(w, "Failed to fetch from YouTube", http.StatusInternalServerError)
				return
			}
			log.Printf("Warning: failed to refresh YouTube metadata: %v", err)
		} else {
			for i, v := range videos {
				if yt, ok := ytByID[v.ID]; ok {
					updated := MergeYouTubeMetadata(v, yt)
					videos[i] = updated
					if saveErr := h.Store.SaveVideo(ctx, updated); saveErr != nil {
						log.Printf("Warning: failed to cache metadata for %s: %v", v.ID, saveErr)
					}
				}
			}
		}
	}

	writeJSON(w, http.StatusOK, videos)
}

// GetVideoByID returns a single stored video with its dialect, level, tags, and cached metadata.
func (h *VideoHandler) GetVideoByID(w http.ResponseWriter, r *http.Request) {
	videoID := r.PathValue("id")
	if videoID == "" {
		videoID = strings.TrimPrefix(r.URL.Path, "/api/videos/")
	}
	videoID = strings.TrimSpace(videoID)
	if videoID == "" {
		http.Error(w, "Missing video ID", http.StatusBadRequest)
		return
	}

	ctx := r.Context()
	stored, err := h.Store.GetVideo(ctx, videoID)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			http.Error(w, "Video not found", http.StatusNotFound)
			return
		}
		http.Error(w, "Failed to load video", http.StatusInternalServerError)
		return
	}

	refresh := r.URL.Query().Get("refresh") == "true"
	if (refresh || stored.Title == "") && h.YouTube != nil {
		ytByID, ytErr := h.YouTube.FetchByIDs(ctx, []string{videoID})
		if ytErr != nil {
			if stored.Title == "" {
				http.Error(w, "Failed to fetch from YouTube", http.StatusInternalServerError)
				return
			}
			log.Printf("Warning: failed to refresh metadata for %s: %v", videoID, ytErr)
		} else if yt, ok := ytByID[videoID]; ok {
			merged := MergeYouTubeMetadata(*stored, yt)
			stored = &merged
			if saveErr := h.Store.SaveVideo(ctx, merged); saveErr != nil {
				log.Printf("Warning: failed to cache metadata for %s: %v", videoID, saveErr)
			}
		} else if stored.Title == "" {
			http.Error(w, "Video not found on YouTube", http.StatusNotFound)
			return
		}
	}

	writeJSON(w, http.StatusOK, stored)
}

// AddVideo validates a YouTube URL/ID + Sapling tags, fetches metadata from YouTube,
// and saves the document in Firestore.
func (h *VideoHandler) AddVideo(w http.ResponseWriter, r *http.Request) {
	var req addVideoRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid JSON body", http.StatusBadRequest)
		return
	}

	rawInput := strings.TrimSpace(req.URL)
	if rawInput == "" {
		rawInput = strings.TrimSpace(req.ID)
	}
	videoID, err := ExtractYouTubeID(rawInput)
	if err != nil {
		http.Error(w, "Valid YouTube URL or video ID is required", http.StatusBadRequest)
		return
	}

	dialect := strings.ToLower(strings.TrimSpace(req.Dialect))
	if dialect != "nl" && dialect != "fl" {
		http.Error(w, "Dialect must be 'nl' (Dutch) or 'fl' (Flemish)", http.StatusBadRequest)
		return
	}

	level := strings.ToUpper(strings.TrimSpace(req.Level))
	if level == "" {
		http.Error(w, "Level is required", http.StatusBadRequest)
		return
	}

	tags := cleanTags(req.Tags)

	ctx := r.Context()
	createdAt := time.Now().UTC()
	if existing, getErr := h.Store.GetVideo(ctx, videoID); getErr == nil && !existing.CreatedAt.IsZero() {
		createdAt = existing.CreatedAt
	}

	ytByID, err := h.YouTube.FetchByIDs(ctx, []string{videoID})
	if err != nil {
		http.Error(w, "Failed to fetch from YouTube", http.StatusBadGateway)
		return
	}
	yt, ok := ytByID[videoID]
	if !ok {
		http.Error(w, "Video not found on YouTube", http.StatusNotFound)
		return
	}

	video := MergeYouTubeMetadata(models.YouTubeVideo{
		ID:        videoID,
		Level:     level,
		Dialect:   dialect,
		Tags:      tags,
		CreatedAt: createdAt,
	}, yt)

	if err := h.Store.SaveVideo(ctx, video); err != nil {
		http.Error(w, "Failed to save video", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusCreated, video)
}

func cleanTags(tags []string) []string {
	cleaned := make([]string, 0, len(tags))
	for _, tag := range tags {
		trimmed := strings.TrimSpace(tag)
		if trimmed != "" {
			cleaned = append(cleaned, trimmed)
		}
	}
	return cleaned
}

func writeJSON(w http.ResponseWriter, statusCode int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(payload)
}
