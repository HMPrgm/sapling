package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sapling/internal/models"
	"sapling/internal/store"
	"strings"
	"sync/atomic"
	"testing"
)

type memoryVideoStore struct {
	videos map[string]models.YouTubeVideo
	order  []string
}

func newMemoryVideoStore(initial ...models.YouTubeVideo) *memoryVideoStore {
	m := &memoryVideoStore{
		videos: make(map[string]models.YouTubeVideo, len(initial)),
	}
	for _, v := range initial {
		m.videos[v.ID] = v
		m.order = append(m.order, v.ID)
	}
	return m
}

func (m *memoryVideoStore) ListVideos(_ context.Context) ([]models.YouTubeVideo, error) {
	out := make([]models.YouTubeVideo, 0, len(m.order))
	for _, id := range m.order {
		out = append(out, m.videos[id])
	}
	return out, nil
}

func (m *memoryVideoStore) GetVideo(_ context.Context, id string) (*models.YouTubeVideo, error) {
	v, ok := m.videos[id]
	if !ok {
		return nil, store.ErrNotFound
	}
	copyV := v
	return &copyV, nil
}

func (m *memoryVideoStore) SaveVideo(_ context.Context, video models.YouTubeVideo) error {
	if _, exists := m.videos[video.ID]; !exists {
		m.order = append(m.order, video.ID)
	}
	m.videos[video.ID] = video
	return nil
}

func TestExtractYouTubeID(t *testing.T) {
	tests := []struct {
		input   string
		wantID  string
		wantErr bool
	}{
		{input: "ZjxhGCbznis", wantID: "ZjxhGCbznis"},
		{input: "https://www.youtube.com/watch?v=ZjxhGCbznis", wantID: "ZjxhGCbznis"},
		{input: "https://youtu.be/aU-BqBL7tZs?t=12", wantID: "aU-BqBL7tZs"},
		{input: "https://www.youtube.com/shorts/TL7oWQ97h58", wantID: "TL7oWQ97h58"},
		{input: "https://www.youtube.com/embed/ZjxhGCbznis", wantID: "ZjxhGCbznis"},
		{input: "not-a-valid-video", wantErr: true},
		{input: "https://example.com/watch?v=ZjxhGCbznis", wantErr: true},
	}

	for _, tc := range tests {
		got, err := ExtractYouTubeID(tc.input)
		if tc.wantErr {
			if err == nil {
				t.Fatalf("ExtractYouTubeID(%q) expected error, got %q", tc.input, got)
			}
			continue
		}
		if err != nil {
			t.Fatalf("ExtractYouTubeID(%q) unexpected error: %v", tc.input, err)
		}
		if got != tc.wantID {
			t.Fatalf("ExtractYouTubeID(%q) = %q, want %q", tc.input, got, tc.wantID)
		}
	}
}

func TestGetVideosUsesCachedFirestoreMetadata(t *testing.T) {
	var ytCalls atomic.Int32
	ytServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ytCalls.Add(1)
		http.Error(w, "should not be called", http.StatusInternalServerError)
	}))
	defer ytServer.Close()

	memStore := newMemoryVideoStore(models.YouTubeVideo{
		ID:      "ZjxhGCbznis",
		Title:   "Cached Dutch Video",
		Level:   "B1",
		Dialect: "nl",
		Tags:    []string{"Conversation"},
	})
	ytClient := NewYouTubeClient("test-key")
	ytClient.BaseURL = ytServer.URL
	h := NewVideoHandler(memStore, ytClient)

	req := httptest.NewRequest(http.MethodGet, "/api/videos", nil)
	rec := httptest.NewRecorder()
	h.GetVideos(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if ytCalls.Load() != 0 {
		t.Fatalf("expected 0 YouTube API calls when cached, got %d", ytCalls.Load())
	}

	var got []models.YouTubeVideo
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if len(got) != 1 || got[0].Title != "Cached Dutch Video" || got[0].Dialect != "nl" {
		t.Fatalf("unexpected response payload: %+v", got)
	}
}

func TestGetVideosHydratesAndBatchesOver50(t *testing.T) {
	var ytCalls atomic.Int32
	ytServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ytCalls.Add(1)
		idsParam := r.URL.Query().Get("id")
		ids := strings.Split(idsParam, ",")
		if len(ids) > maxYouTubeIDsPerBatch {
			t.Fatalf("batch size %d exceeds max %d", len(ids), maxYouTubeIDsPerBatch)
		}

		var resp YouTubeResponse
		for _, id := range ids {
			item := struct {
				ID      string `json:"id"`
				Snippet struct {
					Title        string `json:"title"`
					Description  string `json:"description"`
					ChannelTitle string `json:"channelTitle"`
					PublishedAt  string `json:"publishedAt"`
					Thumbnails   struct {
						High struct {
							URL string `json:"url"`
						} `json:"high"`
					} `json:"thumbnails"`
				} `json:"snippet"`
				ContentDetails struct {
					Duration string `json:"duration"`
				} `json:"contentDetails"`
				Statistics struct {
					ViewCount string `json:"viewCount"`
					LikeCount string `json:"likeCount"`
				} `json:"statistics"`
			}{ID: id}
			item.Snippet.Title = "Title " + id
			item.Snippet.ChannelTitle = "Channel"
			item.ContentDetails.Duration = "PT5M2S"
			item.Statistics.ViewCount = "100"
			resp.Items = append(resp.Items, item)
		}
		_ = json.NewEncoder(w).Encode(resp)
	}))
	defer ytServer.Close()

	memStore := newMemoryVideoStore()
	for i := 0; i < 55; i++ {
		id := fmt.Sprintf("vid_%07d", i)
		_ = memStore.SaveVideo(context.Background(), models.YouTubeVideo{
			ID:      id,
			Level:   "A2",
			Dialect: "fl",
			Tags:    []string{"Comprehension"},
		})
	}

	ytClient := NewYouTubeClient("test-key")
	ytClient.BaseURL = ytServer.URL
	h := NewVideoHandler(memStore, ytClient)

	req := httptest.NewRequest(http.MethodGet, "/api/videos", nil)
	rec := httptest.NewRecorder()
	h.GetVideos(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if ytCalls.Load() != 2 {
		t.Fatalf("expected 2 batched YouTube calls for 55 videos, got %d", ytCalls.Load())
	}

	cached, err := memStore.GetVideo(context.Background(), "vid_0000054")
	if err != nil || cached.Title != "Title vid_0000054" || cached.Duration != "5:02" {
		t.Fatalf("expected hydrated video cached in store, got %+v (err=%v)", cached, err)
	}
}

func TestGetVideoByIDReturnsMetadataAnd404(t *testing.T) {
	memStore := newMemoryVideoStore(models.YouTubeVideo{
		ID:       "aU-BqBL7tZs",
		Title:    "Vlaams Video",
		Duration: "3:15",
		Level:    "A2",
		Dialect:  "fl",
		Tags:     []string{"Comprehension"},
	})
	h := NewVideoHandler(memStore, NewYouTubeClient(""))

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/videos/{id}", h.GetVideoByID)

	req := httptest.NewRequest(http.MethodGet, "/api/videos/aU-BqBL7tZs", nil)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var got models.YouTubeVideo
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if got.Dialect != "fl" || got.Level != "A2" || len(got.Tags) != 1 || got.Tags[0] != "Comprehension" {
		t.Fatalf("expected Sapling metadata in GetVideoByID, got %+v", got)
	}

	reqMissing := httptest.NewRequest(http.MethodGet, "/api/videos/missing12345", nil)
	recMissing := httptest.NewRecorder()
	mux.ServeHTTP(recMissing, reqMissing)
	if recMissing.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown video, got %d", recMissing.Code)
	}
}

func TestAddVideoAndSeedDefaults(t *testing.T) {
	ytServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ids := strings.Split(r.URL.Query().Get("id"), ",")
		var resp YouTubeResponse
		for _, id := range ids {
			item := struct {
				ID      string `json:"id"`
				Snippet struct {
					Title        string `json:"title"`
					Description  string `json:"description"`
					ChannelTitle string `json:"channelTitle"`
					PublishedAt  string `json:"publishedAt"`
					Thumbnails   struct {
						High struct {
							URL string `json:"url"`
						} `json:"high"`
					} `json:"thumbnails"`
				} `json:"snippet"`
				ContentDetails struct {
					Duration string `json:"duration"`
				} `json:"contentDetails"`
				Statistics struct {
					ViewCount string `json:"viewCount"`
					LikeCount string `json:"likeCount"`
				} `json:"statistics"`
			}{ID: id}
			item.Snippet.Title = "Fetched " + id
			item.Snippet.ChannelTitle = "Dutch Channel"
			item.ContentDetails.Duration = "PT10M05S"
			item.Statistics.ViewCount = "42"
			resp.Items = append(resp.Items, item)
		}
		_ = json.NewEncoder(w).Encode(resp)
	}))
	defer ytServer.Close()

	memStore := newMemoryVideoStore()
	ytClient := NewYouTubeClient("test-key")
	ytClient.BaseURL = ytServer.URL
	h := NewVideoHandler(memStore, ytClient)

	if err := SeedDefaultsIfEmpty(context.Background(), h); err != nil {
		t.Fatalf("SeedDefaultsIfEmpty: %v", err)
	}
	seeded, _ := memStore.ListVideos(context.Background())
	if len(seeded) != len(defaultStarterVideos) || seeded[0].Title != "Fetched ZjxhGCbznis" {
		t.Fatalf("unexpected seeded videos (count=%d): %+v", len(seeded), seeded)
	}

	body := `{"url":"https://youtu.be/dQw4w9WgXcQ","level":"b2","dialect":"FL","tags":["Music","Listening"]}`
	req := httptest.NewRequest(http.MethodPost, "/api/videos", bytes.NewBufferString(body))
	rec := httptest.NewRecorder()
	h.AddVideo(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var created models.YouTubeVideo
	if err := json.NewDecoder(rec.Body).Decode(&created); err != nil {
		t.Fatalf("decode created: %v", err)
	}
	if created.ID != "dQw4w9WgXcQ" || created.Level != "B2" || created.Dialect != "fl" || created.Title != "Fetched dQw4w9WgXcQ" {
		t.Fatalf("unexpected created video: %+v", created)
	}

	// Invalid dialect should return 400
	badReq := httptest.NewRequest(http.MethodPost, "/api/videos", bytes.NewBufferString(`{"id":"dQw4w9WgXcQ","level":"A1","dialect":"de"}`))
	badRec := httptest.NewRecorder()
	h.AddVideo(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid dialect, got %d", badRec.Code)
	}
}
