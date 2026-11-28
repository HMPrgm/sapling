package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sapling/internal/auth"
	"sapling/internal/models"
	"sapling/internal/store"
	"strings"
	"testing"
)

type memoryUserStore struct {
	byID       map[string]models.User
	byEmail    map[string]string
	byGoogleID map[string]string
}

func newMemoryUserStore() *memoryUserStore {
	return &memoryUserStore{
		byID:       make(map[string]models.User),
		byEmail:    make(map[string]string),
		byGoogleID: make(map[string]string),
	}
}

func (m *memoryUserStore) GetUserByID(_ context.Context, id string) (*models.User, error) {
	u, ok := m.byID[id]
	if !ok {
		return nil, store.ErrUserNotFound
	}
	copyU := u
	return &copyU, nil
}

func (m *memoryUserStore) GetUserByEmail(_ context.Context, email string) (*models.User, error) {
	id, ok := m.byEmail[strings.ToLower(strings.TrimSpace(email))]
	if !ok {
		return nil, store.ErrUserNotFound
	}
	return m.GetUserByID(context.Background(), id)
}

func (m *memoryUserStore) GetUserByGoogleID(_ context.Context, googleID string) (*models.User, error) {
	id, ok := m.byGoogleID[googleID]
	if !ok {
		return nil, store.ErrUserNotFound
	}
	return m.GetUserByID(context.Background(), id)
}

func (m *memoryUserStore) CreateUser(_ context.Context, user models.User) error {
	if _, exists := m.byID[user.ID]; exists {
		return store.ErrUserExists
	}
	email := strings.ToLower(strings.TrimSpace(user.Email))
	if _, exists := m.byEmail[email]; exists {
		return store.ErrUserExists
	}
	user.Email = email
	m.byID[user.ID] = user
	m.byEmail[email] = user.ID
	if user.GoogleID != "" {
		m.byGoogleID[user.GoogleID] = user.ID
	}
	return nil
}

func (m *memoryUserStore) UpdateUser(_ context.Context, user models.User) error {
	email := strings.ToLower(strings.TrimSpace(user.Email))
	user.Email = email
	m.byID[user.ID] = user
	m.byEmail[email] = user.ID
	if user.GoogleID != "" {
		m.byGoogleID[user.GoogleID] = user.ID
	}
	return nil
}

type mockGoogleOAuth struct {
	configured bool
	info       *GoogleUserInfo
	err        error
	lastCode   string
	lastRedir  string
}

func (g *mockGoogleOAuth) IsConfigured() bool {
	return g.configured
}

func (g *mockGoogleOAuth) AuthCodeURL(redirectURL, state string) string {
	g.lastRedir = redirectURL
	return "https://accounts.google.com/o/oauth2/v2/auth?state=" + url.QueryEscape(state) + "&redirect_uri=" + url.QueryEscape(redirectURL)
}

func (g *mockGoogleOAuth) ExchangeAndVerify(_ context.Context, redirectURL, code string) (*GoogleUserInfo, error) {
	g.lastRedir = redirectURL
	g.lastCode = code
	if g.err != nil {
		return nil, g.err
	}
	return g.info, nil
}

func TestEmailRegisterLoginMeLogout(t *testing.T) {
	userStore := newMemoryUserStore()
	sessions := auth.NewSessionManager("test-secret-key-for-unit-tests")
	h := NewAuthHandler(userStore, sessions, &mockGoogleOAuth{}, "", "")

	// 1. Register
	regReq := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBufferString(`{"name":"Henry","email":"Henry@Example.com","password":"supersecret1"}`))
	regRec := httptest.NewRecorder()
	h.Register(regRec, regReq)

	if regRec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", regRec.Code, regRec.Body.String())
	}
	var sessionCookie *http.Cookie
	for _, c := range regRec.Result().Cookies() {
		if c.Name == auth.SessionCookieName {
			sessionCookie = c
		}
	}
	if sessionCookie == nil || sessionCookie.Value == "" {
		t.Fatalf("expected session cookie after registration")
	}

	// 2. Duplicate email -> 409
	dupReq := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBufferString(`{"name":"Other","email":"henry@example.com","password":"supersecret1"}`))
	dupRec := httptest.NewRecorder()
	h.Register(dupRec, dupReq)
	if dupRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on duplicate email, got %d", dupRec.Code)
	}

	// 3. /api/auth/me with session cookie
	meReq := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	meReq.AddCookie(sessionCookie)
	meRec := httptest.NewRecorder()
	h.Me(meRec, meReq)
	if meRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /me, got %d: %s", meRec.Code, meRec.Body.String())
	}
	var mePayload struct {
		User models.User `json:"user"`
	}
	if err := json.NewDecoder(meRec.Body).Decode(&mePayload); err != nil {
		t.Fatalf("decode /me: %v", err)
	}
	if mePayload.User.Email != "henry@example.com" || mePayload.User.Provider != "local" {
		t.Fatalf("unexpected /me user: %+v", mePayload.User)
	}

	// 4. Wrong password -> 401
	badLogin := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"henry@example.com","password":"wrongpassword"}`))
	badRec := httptest.NewRecorder()
	h.Login(badRec, badLogin)
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on wrong password, got %d", badRec.Code)
	}

	// 5. Valid login -> 200 + session cookie
	goodLogin := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"email":"henry@example.com","password":"supersecret1"}`))
	goodRec := httptest.NewRecorder()
	h.Login(goodRec, goodLogin)
	if goodRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on valid login, got %d: %s", goodRec.Code, goodRec.Body.String())
	}

	// 6. Logout clears cookie
	logoutReq := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	logoutRec := httptest.NewRecorder()
	h.Logout(logoutRec, logoutReq)
	if logoutRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on logout, got %d", logoutRec.Code)
	}
	var cleared bool
	for _, c := range logoutRec.Result().Cookies() {
		if c.Name == auth.SessionCookieName && c.MaxAge < 0 {
			cleared = true
		}
	}
	if !cleared {
		t.Fatalf("expected session cookie cleared on logout")
	}
}

func TestGoogleRegisterAndLoginFlow(t *testing.T) {
	userStore := newMemoryUserStore()
	sessions := auth.NewSessionManager("test-secret-key-for-unit-tests")
	googleMock := &mockGoogleOAuth{
		configured: true,
		info: &GoogleUserInfo{
			Subject:       "google-sub-123",
			Email:         "learner@gmail.com",
			EmailVerified: true,
			Name:          "Dutch Learner",
			Picture:       "https://example.com/avatar.png",
		},
	}
	h := NewAuthHandler(userStore, sessions, googleMock, "", "")

	// 1. Initiate Google registration from frontend proxy host
	initReq := httptest.NewRequest(http.MethodGet, "/api/auth/google/login?intent=register&next=/videos/ZjxhGCbznis", nil)
	initReq.Header.Set("X-Forwarded-Host", "sapling.example.com")
	initReq.Header.Set("X-Forwarded-Proto", "https")
	initRec := httptest.NewRecorder()
	h.GoogleLogin(initRec, initReq)

	if initRec.Code != http.StatusFound {
		t.Fatalf("expected 302 redirect to Google, got %d", initRec.Code)
	}
	if googleMock.lastRedir != "https://sapling.example.com/api/auth/google/callback" {
		t.Fatalf("unexpected redirect URI: %q", googleMock.lastRedir)
	}

	loc, _ := url.Parse(initRec.Header().Get("Location"))
	state := loc.Query().Get("state")
	if state == "" {
		t.Fatalf("expected non-empty state in redirect URL")
	}

	// 2. Callback with matching state registers user and sets session cookie
	cbReq := httptest.NewRequest(http.MethodGet, "/api/auth/google/callback?code=auth-code-1&state="+url.QueryEscape(state), nil)
	cbReq.Header.Set("X-Forwarded-Host", "sapling.example.com")
	cbReq.Header.Set("X-Forwarded-Proto", "https")
	for _, c := range initRec.Result().Cookies() {
		cbReq.AddCookie(c)
	}
	cbRec := httptest.NewRecorder()
	h.GoogleCallback(cbRec, cbReq)

	if cbRec.Code != http.StatusFound {
		t.Fatalf("expected 302 redirect after callback, got %d", cbRec.Code)
	}
	if cbRec.Header().Get("Location") != "/videos/ZjxhGCbznis" {
		t.Fatalf("expected redirect to /videos/ZjxhGCbznis, got %q", cbRec.Header().Get("Location"))
	}

	var sessionCookie *http.Cookie
	for _, c := range cbRec.Result().Cookies() {
		if c.Name == auth.SessionCookieName && c.Value != "" {
			sessionCookie = c
		}
	}
	if sessionCookie == nil {
		t.Fatalf("expected session cookie after Google callback")
	}

	// 3. Verify /api/auth/me returns Google user
	meReq := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	meReq.AddCookie(sessionCookie)
	meRec := httptest.NewRecorder()
	h.Me(meRec, meReq)
	if meRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on /me, got %d", meRec.Code)
	}
	var mePayload struct {
		User models.User `json:"user"`
	}
	_ = json.NewDecoder(meRec.Body).Decode(&mePayload)
	if mePayload.User.Provider != "google" || mePayload.User.Email != "learner@gmail.com" || mePayload.User.AvatarURL != "https://example.com/avatar.png" {
		t.Fatalf("unexpected Google user: %+v", mePayload.User)
	}

	// 4. Subsequent Google login reuses the same user instead of duplicating
	firstID := mePayload.User.ID
	googleMock.info.Name = "Updated Name"
	initReq2 := httptest.NewRequest(http.MethodGet, "/api/auth/google/login?intent=login", nil)
	initRec2 := httptest.NewRecorder()
	h.GoogleLogin(initRec2, initReq2)
	loc2, _ := url.Parse(initRec2.Header().Get("Location"))
	cbReq2 := httptest.NewRequest(http.MethodGet, "/api/auth/google/callback?code=auth-code-2&state="+url.QueryEscape(loc2.Query().Get("state")), nil)
	for _, c := range initRec2.Result().Cookies() {
		cbReq2.AddCookie(c)
	}
	cbRec2 := httptest.NewRecorder()
	h.GoogleCallback(cbRec2, cbReq2)

	updatedUser, err := userStore.GetUserByGoogleID(context.Background(), "google-sub-123")
	if err != nil || updatedUser.ID != firstID || updatedUser.Name != "Updated Name" {
		t.Fatalf("expected reused Google user %q with updated name, got %+v (err=%v)", firstID, updatedUser, err)
	}
}
