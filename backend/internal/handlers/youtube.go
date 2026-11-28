package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sapling/internal/models"
	"strconv"
	"strings"
	"time"
)

const (
	defaultYouTubeVideosEndpoint = "https://www.googleapis.com/youtube/v3/videos"
	maxYouTubeIDsPerBatch        = 50
)

var (
	// ErrInvalidYouTubeInput is returned when a YouTube URL or video ID cannot be parsed.
	ErrInvalidYouTubeInput = errors.New("invalid YouTube URL or video ID")
	youtubeIDPattern       = regexp.MustCompile(`^[a-zA-Z0-9_-]{11}$`)
	durationPattern        = regexp.MustCompile(`PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?`)
)

// YouTubeResponse models the YouTube Data API v3 videos list response.
type YouTubeResponse struct {
	Items []struct {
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
			Duration string `json:"duration"` // ISO 8601 format (e.g., PT29M15S)
		} `json:"contentDetails"`
		Statistics struct {
			ViewCount string `json:"viewCount"`
			LikeCount string `json:"likeCount"`
		} `json:"statistics"`
	} `json:"items"`
}

// YouTubeClient fetches video metadata from the YouTube Data API v3.
type YouTubeClient struct {
	BaseURL    string
	APIKey     string
	HTTPClient *http.Client
}

// NewYouTubeClient constructs a YouTubeClient configured with the given API key.
func NewYouTubeClient(apiKey string) *YouTubeClient {
	return &YouTubeClient{
		BaseURL:    defaultYouTubeVideosEndpoint,
		APIKey:     strings.TrimSpace(apiKey),
		HTTPClient: &http.Client{Timeout: 10 * time.Second},
	}
}

// ExtractYouTubeID parses an 11-character video ID from a raw ID or YouTube URL.
func ExtractYouTubeID(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if youtubeIDPattern.MatchString(trimmed) {
		return trimmed, nil
	}

	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return "", ErrInvalidYouTubeInput
	}

	host := strings.ToLower(strings.TrimPrefix(parsed.Hostname(), "www."))
	host = strings.TrimPrefix(host, "m.")
	pathSegments := strings.Split(strings.Trim(parsed.Path, "/"), "/")

	var candidate string
	switch host {
	case "youtu.be":
		if len(pathSegments) >= 1 {
			candidate = pathSegments[0]
		}
	case "youtube.com", "youtube-nocookie.com":
		if parsed.Path == "/watch" {
			candidate = parsed.Query().Get("v")
		} else if len(pathSegments) >= 2 && (pathSegments[0] == "shorts" || pathSegments[0] == "embed" || pathSegments[0] == "live" || pathSegments[0] == "v") {
			candidate = pathSegments[1]
		}
	}

	if !youtubeIDPattern.MatchString(candidate) {
		return "", ErrInvalidYouTubeInput
	}
	return candidate, nil
}

// FetchByIDs fetches YouTube metadata for the provided video IDs in batches of up to 50.
func (c *YouTubeClient) FetchByIDs(ctx context.Context, ids []string) (map[string]models.YouTubeVideo, error) {
	result := make(map[string]models.YouTubeVideo)
	uniqueIDs := deduplicateIDs(ids)
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	if c.APIKey == "" {
		return nil, errors.New("YOUTUBE_API_KEY is not configured")
	}

	httpClient := c.HTTPClient
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 10 * time.Second}
	}
	baseURL := c.BaseURL
	if baseURL == "" {
		baseURL = defaultYouTubeVideosEndpoint
	}

	now := time.Now().UTC()
	for start := 0; start < len(uniqueIDs); start += maxYouTubeIDsPerBatch {
		end := start + maxYouTubeIDsPerBatch
		if end > len(uniqueIDs) {
			end = len(uniqueIDs)
		}
		batch := uniqueIDs[start:end]

		reqURL := fmt.Sprintf("%s?part=snippet,contentDetails,statistics&id=%s&key=%s",
			baseURL, url.QueryEscape(strings.Join(batch, ",")), url.QueryEscape(c.APIKey))

		req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
		if err != nil {
			return nil, err
		}

		resp, err := httpClient.Do(req)
		if err != nil {
			return nil, err
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			return nil, fmt.Errorf("youtube API returned status %d", resp.StatusCode)
		}

		var ytData YouTubeResponse
		decodeErr := json.NewDecoder(resp.Body).Decode(&ytData)
		resp.Body.Close()
		if decodeErr != nil {
			return nil, decodeErr
		}

		for _, item := range ytData.Items {
			views, _ := strconv.Atoi(item.Statistics.ViewCount)
			likes, _ := strconv.Atoi(item.Statistics.LikeCount)
			result[item.ID] = models.YouTubeVideo{
				ID:                item.ID,
				Title:             item.Snippet.Title,
				Description:       item.Snippet.Description,
				Thumbnail:         item.Snippet.Thumbnails.High.URL,
				Channel:           item.Snippet.ChannelTitle,
				Duration:          formatDuration(item.ContentDetails.Duration),
				Views:             views,
				Likes:             likes,
				Dislikes:          0,
				Comments:          []string{},
				Date:              item.Snippet.PublishedAt,
				URL:               "https://www.youtube.com/watch?v=" + item.ID,
				MetadataUpdatedAt: now,
			}
		}
	}

	return result, nil
}

// MergeYouTubeMetadata combines Sapling's stored fields (Level, Dialect, Tags, CreatedAt)
// with fetched YouTube metadata into a single document.
func MergeYouTubeMetadata(stored models.YouTubeVideo, yt models.YouTubeVideo) models.YouTubeVideo {
	merged := yt
	merged.ID = stored.ID
	merged.Level = stored.Level
	merged.Dialect = stored.Dialect
	merged.Tags = stored.Tags
	merged.CreatedAt = stored.CreatedAt
	if merged.Tags == nil {
		merged.Tags = []string{}
	}
	if merged.Comments == nil {
		merged.Comments = []string{}
	}
	if merged.URL == "" && stored.ID != "" {
		merged.URL = "https://www.youtube.com/watch?v=" + stored.ID
	}
	return merged
}

func deduplicateIDs(ids []string) []string {
	seen := make(map[string]struct{}, len(ids))
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		trimmed := strings.TrimSpace(id)
		if trimmed == "" {
			continue
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
	}
	return out
}

func formatDuration(pt string) string {
	matches := durationPattern.FindStringSubmatch(pt)
	if len(matches) == 0 {
		return pt
	}

	h, m, s := matches[1], matches[2], matches[3]
	if m == "" {
		m = "0"
	}
	if s == "" {
		s = "0"
	}

	if len(s) == 1 {
		s = "0" + s
	}

	if h != "" {
		if len(m) == 1 {
			m = "0" + m
		}
		return fmt.Sprintf("%s:%s:%s", h, m, s)
	}
	return fmt.Sprintf("%s:%s", m, s)
}
