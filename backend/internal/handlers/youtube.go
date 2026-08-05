package handlers

import (
	"fmt"
	"regexp"
)

// Adjust to your actual path

// 1. What you store in your database
type StoredVideo struct {
	ID      string
	Level   string
	Dialect string
	Tags    []string
}

// 2. What YouTube returns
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
			Duration string `json:"duration"` // Comes in ISO 8601 format (e.g., PT29M15S)
		} `json:"contentDetails"`
		Statistics struct {
			ViewCount string `json:"viewCount"`
			LikeCount string `json:"likeCount"`
		} `json:"statistics"`
	} `json:"items"`
}

func formatDuration(pt string) string {
	re := regexp.MustCompile(`PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?`)
	matches := re.FindStringSubmatch(pt)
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

	// Pad seconds with leading zero if needed
	if len(s) == 1 {
		s = "0" + s
	}

	if h != "" {
		// Pad minutes if there is an hour
		if len(m) == 1 {
			m = "0" + m
		}
		return fmt.Sprintf("%s:%s:%s", h, m, s)
	}
	return fmt.Sprintf("%s:%s", m, s)
}
