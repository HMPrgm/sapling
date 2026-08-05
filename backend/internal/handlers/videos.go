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

func GetVideos(w http.ResponseWriter, r *http.Request) {
	// 1. Fetch your stored videos (in reality, this comes from your DB)
	storedVideos := []StoredVideo{
		{ID: "_8JdMybVG7U", Level: "A1-A2", Dialect: "Dutch", Tags: []string{"Dutch", "Hotel"}},
		{ID: "zJS5GquVyDc", Level: "B1", Dialect: "Flemish", Tags: []string{"Flemish", "Grammar"}},
	}

	fmt.Println("Stored Videos:", storedVideos) // Debugging line
	// 2. Extract IDs for the YouTube API batch request
	var ids []string
	storedMap := make(map[string]StoredVideo)
	for _, sv := range storedVideos {
		ids = append(ids, sv.ID)
		storedMap[sv.ID] = sv
	}
	idString := strings.Join(ids, ",")

	// 3. Call the YouTube API
	apiKey := os.Getenv("YOUTUBE_API_KEY")  // Make sure this is set in your env
	fmt.Println("YouTube API Key:", apiKey) // Debugging line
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
	fmt.Println("Final Videos:", finalVideos) // Debugging line
	// 5. Send to frontend
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(finalVideos)
}
