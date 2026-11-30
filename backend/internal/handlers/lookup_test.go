package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLookupDutchParsesAndStripsHTML(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/page/definition/gezellig":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{
				"nl": [{
					"partOfSpeech": "Adjective",
					"language": "Dutch",
					"definitions": [
						{
							"definition": "<span class=\"usage-label-sense\"></span> having a friendly ambiance; <a href=\"/wiki/cosy\">cosy</a>, <a href=\"/wiki/nice\">nice</a>",
							"parsedExamples": [
								{"example": "Het was heel <b>gezellig</b>.", "translation": "It was very cosy."}
							]
						}
					]
				}]
			}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	h := NewLookupHandler()
	h.BaseURL = srv.URL

	req := httptest.NewRequest(http.MethodGet, "/api/vocab/lookup?term=Gezellig", nil)
	rec := httptest.NewRecorder()
	h.Lookup(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var got LookupResponse
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if !got.Found || got.Term != "gezellig" || len(got.Entries) != 1 {
		t.Fatalf("unexpected lookup response: %+v", got)
	}
	wantDef := "having a friendly ambiance; cosy, nice"
	if got.Entries[0].Definitions[0] != wantDef {
		t.Fatalf("got def %q, want %q", got.Entries[0].Definitions[0], wantDef)
	}
	if len(got.Entries[0].Examples) != 1 || got.Entries[0].Examples[0].Example != "Het was heel gezellig." {
		t.Fatalf("unexpected examples: %+v", got.Entries[0].Examples)
	}
}

func TestLookupDutchHandlesMissingAndValidation(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"en": [{"partOfSpeech": "Noun", "definitions": [{"definition": "only english"}]}]}`))
	}))
	defer srv.Close()

	h := NewLookupHandler()
	h.BaseURL = srv.URL

	// Missing term -> 400
	badReq := httptest.NewRequest(http.MethodGet, "/api/vocab/lookup", nil)
	badRec := httptest.NewRecorder()
	h.Lookup(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when term missing, got %d", badRec.Code)
	}

	// No "nl" section -> 200 with found=false
	missReq := httptest.NewRequest(http.MethodGet, "/api/vocab/lookup?term=hello", nil)
	missRec := httptest.NewRecorder()
	h.Lookup(missRec, missReq)
	if missRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", missRec.Code)
	}
	var got LookupResponse
	if err := json.NewDecoder(missRec.Body).Decode(&got); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if got.Found || len(got.Entries) != 0 {
		t.Fatalf("expected found=false, got %+v", got)
	}
}
