package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/mail"
	"net/url"
	"sapling/internal/auth"
	"sapling/internal/models"
	"sapling/internal/store"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
	"google.golang.org/api/idtoken"
)

const (
	oauthStateCookieName = "sapling_oauth_state"
	oauthNextCookieName  = "sapling_oauth_next"
	minPasswordLength    = 8
)

// GoogleUserInfo holds verified identity claims returned by Google OAuth.
type GoogleUserInfo struct {
	Subject       string
	Email         string
	EmailVerified bool
	Name          string
	Picture       string
}

// GoogleOAuthClient abstracts Google's authorization URL generation and code verification.
type GoogleOAuthClient interface {
	IsConfigured() bool
	AuthCodeURL(redirectURL, state string) string
	ExchangeAndVerify(ctx context.Context, redirectURL, code string) (*GoogleUserInfo, error)
}

type defaultGoogleOAuthClient struct {
	clientID     string
	clientSecret string
}

// NewGoogleOAuthClient constructs a GoogleOAuthClient using the given OAuth 2.0 credentials.
func NewGoogleOAuthClient(clientID, clientSecret string) GoogleOAuthClient {
	return &defaultGoogleOAuthClient{
		clientID:     strings.TrimSpace(clientID),
		clientSecret: strings.TrimSpace(clientSecret),
	}
}

func (g *defaultGoogleOAuthClient) IsConfigured() bool {
	return g.clientID != "" && g.clientSecret != ""
}

func (g *defaultGoogleOAuthClient) oauthConfig(redirectURL string) *oauth2.Config {
	return &oauth2.Config{
		ClientID:     g.clientID,
		ClientSecret: g.clientSecret,
		RedirectURL:  redirectURL,
		Scopes:       []string{"openid", "email", "profile"},
		Endpoint:     google.Endpoint,
	}
}

func (g *defaultGoogleOAuthClient) AuthCodeURL(redirectURL, state string) string {
	return g.oauthConfig(redirectURL).AuthCodeURL(
		state,
		oauth2.SetAuthURLParam("prompt", "select_account"),
	)
}

func (g *defaultGoogleOAuthClient) ExchangeAndVerify(ctx context.Context, redirectURL, code string) (*GoogleUserInfo, error) {
	token, err := g.oauthConfig(redirectURL).Exchange(ctx, code)
	if err != nil {
		return nil, err
	}
	rawIDToken, ok := token.Extra("id_token").(string)
	if !ok || rawIDToken == "" {
		return nil, errors.New("missing id_token in Google OAuth response")
	}

	payload, err := idtoken.Validate(ctx, rawIDToken, g.clientID)
	if err != nil {
		return nil, err
	}

	email, _ := payload.Claims["email"].(string)
	emailVerified, _ := payload.Claims["email_verified"].(bool)
	name, _ := payload.Claims["name"].(string)
	picture, _ := payload.Claims["picture"].(string)

	return &GoogleUserInfo{
		Subject:       payload.Subject,
		Email:         strings.ToLower(strings.TrimSpace(email)),
		EmailVerified: emailVerified,
		Name:          strings.TrimSpace(name),
		Picture:       strings.TrimSpace(picture),
	}, nil
}

// AuthHandler serves registration, email/password login, Google OAuth, and session endpoints.
type AuthHandler struct {
	Users             store.UserStore
	Sessions          *auth.SessionManager
	Google            GoogleOAuthClient
	AppBaseURL        string
	GoogleRedirectURL string
}

// NewAuthHandler constructs an AuthHandler with the required dependencies.
func NewAuthHandler(
	users store.UserStore,
	sessions *auth.SessionManager,
	googleClient GoogleOAuthClient,
	appBaseURL string,
	googleRedirectURL string,
) *AuthHandler {
	return &AuthHandler{
		Users:             users,
		Sessions:          sessions,
		Google:            googleClient,
		AppBaseURL:        strings.TrimRight(strings.TrimSpace(appBaseURL), "/"),
		GoogleRedirectURL: strings.TrimSpace(googleRedirectURL),
	}
}

type registerRequest struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// Register creates a new local user account, sets a session cookie, and returns the user.
func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	name := strings.TrimSpace(req.Name)
	if name == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Name is required"})
		return
	}

	email, err := normalizeEmail(req.Email)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "A valid email address is required"})
		return
	}

	if len(req.Password) < minPasswordLength {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": fmt.Sprintf("Password must be at least %d characters", minPasswordLength)})
		return
	}

	ctx := r.Context()
	if _, err := h.Users.GetUserByEmail(ctx, email); err == nil {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "An account with this email already exists"})
		return
	} else if !errors.Is(err, store.ErrUserNotFound) {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to check existing user"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to hash password"})
		return
	}

	userID, err := auth.GenerateRandomHex(16)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to generate user ID"})
		return
	}

	now := time.Now().UTC()
	user := models.User{
		ID:           userID,
		Email:        email,
		Name:         name,
		Provider:     "local",
		PasswordHash: string(hash),
		CreatedAt:    now,
		UpdatedAt:    now,
	}

	if err := h.Users.CreateUser(ctx, user); err != nil {
		if errors.Is(err, store.ErrUserExists) {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "An account with this email already exists"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to create account"})
		return
	}

	if err := h.Sessions.SetCookie(w, r, user.ID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to create session"})
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{"user": user})
}

// Login authenticates an email/password account and sets a signed session cookie.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid JSON body"})
		return
	}

	email, err := normalizeEmail(req.Email)
	if err != nil || req.Password == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email and password are required"})
		return
	}

	user, err := h.Users.GetUserByEmail(r.Context(), email)
	if err != nil {
		if errors.Is(err, store.ErrUserNotFound) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid email or password"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to look up account"})
		return
	}

	if user.PasswordHash == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "This account uses Google Sign-In. Please continue with Google."})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid email or password"})
		return
	}

	if err := h.Sessions.SetCookie(w, r, user.ID); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to create session"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

// Logout clears the session cookie.
func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	h.Sessions.ClearCookie(w, r)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Me returns the currently authenticated user, or 401 if unauthenticated.
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	userID, err := h.Sessions.UserIDFromRequest(r)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Not authenticated"})
		return
	}

	user, err := h.Users.GetUserByID(r.Context(), userID)
	if err != nil {
		if errors.Is(err, store.ErrUserNotFound) {
			h.Sessions.ClearCookie(w, r)
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Not authenticated"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Failed to load user"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}

// GoogleLogin initiates the Google OAuth 2.0 Authorization Code flow.
func (h *AuthHandler) GoogleLogin(w http.ResponseWriter, r *http.Request) {
	intent := r.URL.Query().Get("intent")
	fallbackPage := "/login"
	if intent == "register" {
		fallbackPage = "/register"
	}

	if h.Google == nil || !h.Google.IsConfigured() {
		http.Redirect(w, r, fallbackPage+"?error=google_not_configured", http.StatusFound)
		return
	}

	state, err := auth.GenerateRandomHex(24)
	if err != nil {
		http.Redirect(w, r, fallbackPage+"?error=google_oauth_failed", http.StatusFound)
		return
	}

	secure := auth.IsHTTPSRequest(r)
	http.SetCookie(w, &http.Cookie{
		Name:     oauthStateCookieName,
		Value:    state,
		Path:     "/",
		MaxAge:   600,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})

	nextPath := sanitizeNextPath(r.URL.Query().Get("next"))
	http.SetCookie(w, &http.Cookie{
		Name:     oauthNextCookieName,
		Value:    url.QueryEscape(nextPath),
		Path:     "/",
		MaxAge:   600,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})

	redirectURL := h.resolveRedirectURL(r)
	http.Redirect(w, r, h.Google.AuthCodeURL(redirectURL, state), http.StatusFound)
}

// GoogleCallback handles the OAuth 2.0 callback, registers or logs in the user, and sets a session cookie.
func (h *AuthHandler) GoogleCallback(w http.ResponseWriter, r *http.Request) {
	secure := auth.IsHTTPSRequest(r)
	nextPath := "/"
	if nextCookie, err := r.Cookie(oauthNextCookieName); err == nil {
		if decoded, decErr := url.QueryUnescape(nextCookie.Value); decErr == nil {
			nextPath = sanitizeNextPath(decoded)
		}
	}

	stateCookie, stateErr := r.Cookie(oauthStateCookieName)
	clearOAuthCookies(w, secure)

	if r.URL.Query().Get("error") != "" {
		http.Redirect(w, r, "/login?error=google_cancelled", http.StatusFound)
		return
	}

	queryState := r.URL.Query().Get("state")
	if stateErr != nil || stateCookie.Value == "" || queryState != stateCookie.Value {
		http.Redirect(w, r, "/login?error=invalid_oauth_state", http.StatusFound)
		return
	}

	code := r.URL.Query().Get("code")
	if code == "" || h.Google == nil || !h.Google.IsConfigured() {
		http.Redirect(w, r, "/login?error=google_oauth_failed", http.StatusFound)
		return
	}

	redirectURL := h.resolveRedirectURL(r)
	info, err := h.Google.ExchangeAndVerify(r.Context(), redirectURL, code)
	if err != nil {
		log.Printf("Google OAuth verification failed: %v", err)
		http.Redirect(w, r, "/login?error=google_oauth_failed", http.StatusFound)
		return
	}
	if !info.EmailVerified || info.Email == "" || info.Subject == "" {
		http.Redirect(w, r, "/login?error=google_unverified_email", http.StatusFound)
		return
	}

	user, err := h.findOrCreateGoogleUser(r.Context(), info)
	if err != nil {
		if errors.Is(err, store.ErrUserExists) {
			http.Redirect(w, r, "/login?error=use_password", http.StatusFound)
			return
		}
		log.Printf("Failed to persist Google user: %v", err)
		http.Redirect(w, r, "/login?error=google_oauth_failed", http.StatusFound)
		return
	}

	if err := h.Sessions.SetCookie(w, r, user.ID); err != nil {
		http.Redirect(w, r, "/login?error=google_oauth_failed", http.StatusFound)
		return
	}

	http.Redirect(w, r, nextPath, http.StatusFound)
}

func (h *AuthHandler) findOrCreateGoogleUser(ctx context.Context, info *GoogleUserInfo) (*models.User, error) {
	now := time.Now().UTC()
	user, err := h.Users.GetUserByGoogleID(ctx, info.Subject)
	if err == nil {
		if user.Name != info.Name && info.Name != "" {
			user.Name = info.Name
		}
		if info.Picture != "" {
			user.AvatarURL = info.Picture
		}
		user.UpdatedAt = now
		if updateErr := h.Users.UpdateUser(ctx, *user); updateErr != nil {
			return nil, updateErr
		}
		return user, nil
	}
	if !errors.Is(err, store.ErrUserNotFound) {
		return nil, err
	}

	existingByEmail, err := h.Users.GetUserByEmail(ctx, info.Email)
	if err == nil {
		// Prevent a pre-registered unverified local password account from being merged silently.
		if existingByEmail.GoogleID == "" && existingByEmail.PasswordHash != "" {
			return nil, store.ErrUserExists
		}
		existingByEmail.GoogleID = info.Subject
		if info.Name != "" {
			existingByEmail.Name = info.Name
		}
		if info.Picture != "" {
			existingByEmail.AvatarURL = info.Picture
		}
		existingByEmail.UpdatedAt = now
		if updateErr := h.Users.UpdateUser(ctx, *existingByEmail); updateErr != nil {
			return nil, updateErr
		}
		return existingByEmail, nil
	}
	if !errors.Is(err, store.ErrUserNotFound) {
		return nil, err
	}

	userID, err := auth.GenerateRandomHex(16)
	if err != nil {
		return nil, err
	}
	displayName := info.Name
	if displayName == "" {
		displayName = strings.Split(info.Email, "@")[0]
	}

	newUser := models.User{
		ID:        userID,
		Email:     info.Email,
		Name:      displayName,
		AvatarURL: info.Picture,
		Provider:  "google",
		GoogleID:  info.Subject,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := h.Users.CreateUser(ctx, newUser); err != nil {
		return nil, err
	}
	return &newUser, nil
}

func (h *AuthHandler) resolveRedirectURL(r *http.Request) string {
	if h.GoogleRedirectURL != "" {
		return h.GoogleRedirectURL
	}
	if h.AppBaseURL != "" {
		return h.AppBaseURL + "/api/auth/google/callback"
	}
	scheme := "http"
	if auth.IsHTTPSRequest(r) {
		scheme = "https"
	}
	host := strings.TrimSpace(r.Header.Get("X-Forwarded-Host"))
	if host != "" {
		host = strings.TrimSpace(strings.Split(host, ",")[0])
	}
	if host == "" {
		host = r.Host
	}
	return fmt.Sprintf("%s://%s/api/auth/google/callback", scheme, host)
}

func clearOAuthCookies(w http.ResponseWriter, secure bool) {
	for _, name := range []string{oauthStateCookieName, oauthNextCookieName} {
		http.SetCookie(w, &http.Cookie{
			Name:     name,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   secure,
			SameSite: http.SameSiteLaxMode,
		})
	}
}

func sanitizeNextPath(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !strings.HasPrefix(trimmed, "/") || strings.HasPrefix(trimmed, "//") {
		return "/"
	}
	return trimmed
}

func normalizeEmail(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || addr.Address != trimmed {
		return "", errors.New("invalid email")
	}
	return strings.ToLower(addr.Address), nil
}
