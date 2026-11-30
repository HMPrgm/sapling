package handlers

import (
	"context"
	"encoding/json"
	"errors"
	stdhtml "html"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const defaultWiktionaryBaseURL = "https://en.wiktionary.org/api/rest_v1"

// LookupExample holds an example sentence and optional English translation from Wiktionary.
type LookupExample struct {
	Example     string `json:"example"`
	Translation string `json:"translation,omitempty"`
}

// LookupEntry groups Wiktionary definitions for a Dutch/Flemish part of speech.
type LookupEntry struct {
	PartOfSpeech string          `json:"partOfSpeech"`
	Definitions  []string        `json:"definitions"`
	Examples     []LookupExample `json:"examples,omitempty"`
}

// LookupResponse is returned by GET /api/vocab/lookup.
type LookupResponse struct {
	Term          string        `json:"term"`
	Found         bool          `json:"found"`
	Entries       []LookupEntry `json:"entries"`
	WiktionaryURL string        `json:"wiktionaryUrl"`
}

type wiktionaryDefinitionSection struct {
	PartOfSpeech string `json:"partOfSpeech"`
	Language     string `json:"language"`
	Definitions  []struct {
		Definition     string `json:"definition"`
		ParsedExamples []struct {
			Example     string `json:"example"`
			Translation string `json:"translation"`
		} `json:"parsedExamples"`
	} `json:"definitions"`
}

// LookupHandler proxies Dutch/Flemish word definitions from Wiktionary.
type LookupHandler struct {
	BaseURL    string
	HTTPClient *http.Client
	UserAgent  string
}

// NewLookupHandler constructs a LookupHandler targeting Wiktionary's REST API.
func NewLookupHandler() *LookupHandler {
	return &LookupHandler{
		BaseURL: defaultWiktionaryBaseURL,
		HTTPClient: &http.Client{
			Timeout: 8 * time.Second,
		},
		UserAgent: "SaplingLanguageApp/1.0 (https://github.com/HMPrgm/sapling)",
	}
}

// Lookup fetches Dutch/Flemish definitions from Wiktionary for ?term=...
func (h *LookupHandler) Lookup(w http.ResponseWriter, r *http.Request) {
	term := strings.TrimSpace(r.URL.Query().Get("term"))
	if term == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "term query parameter is required"})
		return
	}
	if len([]rune(term)) > 100 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "term is too long"})
		return
	}

	result, err := h.LookupDutch(r.Context(), term)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Failed to query Wiktionary"})
		return
	}

	writeJSON(w, http.StatusOK, result)
}

// LookupDutch queries Wiktionary for the "nl" section of term (falling back to lowercase).
func (h *LookupHandler) LookupDutch(ctx context.Context, term string) (*LookupResponse, error) {
	candidates := []string{term}
	lower := strings.ToLower(term)
	if lower != term {
		candidates = append(candidates, lower)
	}

	var sections []wiktionaryDefinitionSection
	matchedTerm := term
	for _, candidate := range candidates {
		foundSections, ok, err := h.fetchDutchSections(ctx, candidate)
		if err != nil {
			return nil, err
		}
		if ok {
			sections = foundSections
			matchedTerm = candidate
			break
		}
	}

	entries := make([]LookupEntry, 0, len(sections))
	for _, sec := range sections {
		defs := make([]string, 0, 4)
		examples := make([]LookupExample, 0, 2)

		for _, rawDef := range sec.Definitions {
			cleanedDef := cleanWiktionaryText(rawDef.Definition)
			if cleanedDef != "" && len(defs) < 4 {
				defs = append(defs, cleanedDef)
			}
			for _, ex := range rawDef.ParsedExamples {
				if len(examples) >= 2 {
					break
				}
				cleanedEx := cleanWiktionaryText(ex.Example)
				if cleanedEx == "" {
					continue
				}
				examples = append(examples, LookupExample{
					Example:     cleanedEx,
					Translation: cleanWiktionaryText(ex.Translation),
				})
			}
		}

		if len(defs) == 0 {
			continue
		}
		entries = append(entries, LookupEntry{
			PartOfSpeech: strings.TrimSpace(sec.PartOfSpeech),
			Definitions:  defs,
			Examples:     examples,
		})
	}

	return &LookupResponse{
		Term:          matchedTerm,
		Found:         len(entries) > 0,
		Entries:       entries,
		WiktionaryURL: "https://en.wiktionary.org/wiki/" + url.PathEscape(strings.ReplaceAll(matchedTerm, " ", "_")) + "#Dutch",
	}, nil
}

var errWiktionaryNotFound = errors.New("wiktionary entry not found")

func (h *LookupHandler) fetchDutchSections(ctx context.Context, term string) ([]wiktionaryDefinitionSection, bool, error) {
	base := strings.TrimRight(h.BaseURL, "/")
	if base == "" {
		base = defaultWiktionaryBaseURL
	}
	client := h.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}

	endpoint := base + "/page/definition/" + url.PathEscape(term)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, false, err
	}
	if h.UserAgent != "" {
		req.Header.Set("User-Agent", h.UserAgent)
	}
	req.Header.Set("Accept", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return nil, false, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return nil, false, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, false, errWiktionaryNotFound
	}

	var byLang map[string][]wiktionaryDefinitionSection
	if err := json.NewDecoder(resp.Body).Decode(&byLang); err != nil {
		return nil, false, err
	}

	nlSections := byLang["nl"]
	if len(nlSections) == 0 {
		return nil, false, nil
	}
	return nlSections, true, nil
}

func cleanWiktionaryText(raw string) string {
	stripped := stripHTMLTags(raw)
	unescaped := stdhtml.UnescapeString(stripped)
	return strings.Join(strings.Fields(unescaped), " ")
}

func stripHTMLTags(input string) string {
	var b strings.Builder
	b.Grow(len(input))
	inTag := false
	for _, r := range input {
		switch r {
		case '<':
			inTag = true
		case '>':
			inTag = false
		default:
			if !inTag {
				b.WriteRune(r)
			}
		}
	}
	return b.String()
}
