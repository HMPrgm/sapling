package handlers

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"sapling/internal/models"
	"strconv"
	"strings"
)

func getMapOfStoredVideos() map[string]StoredVideo {
	videoMap := make(map[string]StoredVideo, len(storedVideos))
	for _, sv := range storedVideos {
		videoMap[sv.ID] = sv
	}
	return videoMap
}

var storedVideos = []StoredVideo{
	{ID: "ZjxhGCbznis", Level: "B1", Dialect: "nl", Tags: []string{"Conversation"}},
	{ID: "aU-BqBL7tZs", Level: "A2", Dialect: "fl", Tags: []string{"Comprehension"}},
	{ID: "TL7oWQ97h58", Level: "A1", Dialect: "nl", Tags: []string{"Comprehension"}},
}

var videoMap = getMapOfStoredVideos()

func GetVideos(w http.ResponseWriter, r *http.Request) {
	// 1. Simulate DB

	// 2. Prepare IDs for YouTube API
	var ids []string
	storedMap := make(map[string]StoredVideo)
	for _, sv := range storedVideos {
		ids = append(ids, sv.ID)
		storedMap[sv.ID] = sv
	}
	idString := strings.Join(ids, ",")
	// 3. Fetch from YouTube API
	apiKey := os.Getenv("YOUTUBE_API_KEY")
	url := fmt.Sprintf("https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=%s&key=%s", idString, apiKey)

	resp, err := http.Get(url)
	if err != nil || resp.StatusCode != 200 {
		http.Error(w, "Failed to fetch from YouTube", http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	var ytData YouTubeResponse
	if err := json.NewDecoder(resp.Body).Decode(&ytData); err != nil {
		http.Error(w, "Failed to decode YouTube response", http.StatusInternalServerError)
		return
	}

	// 4. Merge the data
	var finalVideos []models.YouTubeVideo
	finalVideos = mergeVideos(ytData, storedMap, finalVideos)
	// 5. Send to frontend
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(finalVideos)
}

func GetVideoByID(w http.ResponseWriter, r *http.Request) {
	// Extract video ID from URL path
	videoID := strings.TrimPrefix(r.URL.Path, "/api/videos/")

	
	if videoID == "" {
		http.Error(w, "Missing video ID", http.StatusBadRequest)
		return
	}
	storedInfo, exists := videoMap[videoID]
	if !exists {
		http.Error(w, "Video not found in stored videos", http.StatusNotFound)
		return
	}

	// Fetch video details from YouTube API
	apiKey := os.Getenv("YOUTUBE_API_KEY")
	url := fmt.Sprintf("https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=%s&key=%s", videoID, apiKey)

	resp, err := http.Get(url)
	if err != nil || resp.StatusCode != 200 {
		http.Error(w, "Failed to fetch from YouTube", http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	var ytData YouTubeResponse
	if err := json.NewDecoder(resp.Body).Decode(&ytData); err != nil {
		http.Error(w, "Failed to decode YouTube response", http.StatusInternalServerError)
		return
	}

	if len(ytData.Items) == 0 {
		http.Error(w, "Video not found", http.StatusNotFound)
		return
	}

	item := ytData.Items[0]
	views, _ := strconv.Atoi(item.Statistics.ViewCount)
	likes, _ := strconv.Atoi(item.Statistics.LikeCount)

	video := models.YouTubeVideo{
		ID:          item.ID,
		Title:       item.Snippet.Title,
		Description: item.Snippet.Description,
		Thumbnail:   item.Snippet.Thumbnails.High.URL,
		Channel:     item.Snippet.ChannelTitle,
		Duration:    formatDuration(item.ContentDetails.Duration),
		Views:       views,
		Likes:       likes,
		Dislikes:    0,          // Not available in API
		Comments:    []string{}, // Requires separate API call
		Date:        item.Snippet.PublishedAt,
		URL:         "https://www.youtube.com/watch?v=" + item.ID,
		Level:       storedInfo.Level,
		Tags:        storedInfo.Tags,
		Dialect:     storedInfo.Dialect,
	}

	// Send to frontend
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(video)
}

func mergeVideos(ytData YouTubeResponse, storedMap map[string]StoredVideo, finalVideos []models.YouTubeVideo) []models.YouTubeVideo {
	for _, item := range ytData.Items {
		storedInfo := storedMap[item.ID]

		views, _ := strconv.Atoi(item.Statistics.ViewCount)
		likes, _ := strconv.Atoi(item.Statistics.LikeCount)

		video := models.YouTubeVideo{
			ID:          item.ID,
			Title:       item.Snippet.Title,
			Description: item.Snippet.Description,
			Thumbnail:   item.Snippet.Thumbnails.High.URL,
			Channel:     item.Snippet.ChannelTitle,
			Duration:    formatDuration(item.ContentDetails.Duration),
			Views:       views,
			Likes:       likes,
			Dislikes:    0,          // Not available in API
			Comments:    []string{}, // Requires separate API call
			Date:        item.Snippet.PublishedAt,
			URL:         "https://www.youtube.com/watch?v=" + item.ID,
			Level:       storedInfo.Level,
			Tags:        storedInfo.Tags,
			Dialect:     storedInfo.Dialect,
		}
		finalVideos = append(finalVideos, video)
	}
	return finalVideos
}
