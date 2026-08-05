package models

type YouTubeVideo struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Thumbnail   string   `json:"thumbnail"`
	Channel     string   `json:"channel"`
	Duration    string   `json:"duration"`
	Views       int      `json:"views"`
	Likes       int      `json:"likes"`
	Dislikes    int      `json:"dislikes"`
	Comments    []string `json:"comments"`
	Date        string   `json:"date"`
	URL         string   `json:"url"`
	Level       string   `json:"level"`
	Tags        []string `json:"tags"`
	Dialect     string   `json:"dialect"`
}
