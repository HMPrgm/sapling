package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"
)

const (
	// SessionCookieName is the HTTP-only cookie storing the signed user session token.
	SessionCookieName = "sapling_session"
	// DefaultSessionTTL is the lifetime of a signed user session.
	DefaultSessionTTL = 7 * 24 * time.Hour
)

// ErrInvalidSession is returned when a session cookie is missing, malformed, expired, or forged.
var ErrInvalidSession = errors.New("invalid or expired session")

type sessionClaims struct {
	UserID    string `json:"uid"`
	ExpiresAt int64  `json:"exp"`
}

// SessionManager signs and verifies HTTP-only session cookies using HMAC-SHA256.
type SessionManager struct {
	secret []byte
	ttl    time.Duration
}

// NewSessionManager creates a SessionManager from secret. When secret is empty, an ephemeral
// random key is generated for local development.
func NewSessionManager(secret string) *SessionManager {
	trimmed := strings.TrimSpace(secret)
	var key []byte
	if trimmed == "" {
		key = make([]byte, 32)
		if _, err := rand.Read(key); err != nil {
			log.Fatalf("Failed to generate ephemeral session key: %v", err)
		}
		log.Println("Warning: SESSION_SECRET not set; using ephemeral session key (sessions will reset on restart)")
	} else {
		key = []byte(trimmed)
	}
	return &SessionManager{
		secret: key,
		ttl:    DefaultSessionTTL,
	}
}

// Sign creates a signed session token for userID.
func (m *SessionManager) Sign(userID string) (string, error) {
	if userID == "" {
		return "", errors.New("user ID is required")
	}
	claims := sessionClaims{
		UserID:    userID,
		ExpiresAt: time.Now().UTC().Add(m.ttl).Unix(),
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	sig := m.computeMAC(encoded)
	return encoded + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

// Verify validates token's HMAC signature and expiration, returning the authenticated user ID.
func (m *SessionManager) Verify(token string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return "", ErrInvalidSession
	}

	sigBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", ErrInvalidSession
	}
	expectedSig := m.computeMAC(parts[0])
	if !hmac.Equal(sigBytes, expectedSig) {
		return "", ErrInvalidSession
	}

	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", ErrInvalidSession
	}
	var claims sessionClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return "", ErrInvalidSession
	}
	if claims.UserID == "" || time.Now().UTC().Unix() > claims.ExpiresAt {
		return "", ErrInvalidSession
	}
	return claims.UserID, nil
}

// SetCookie writes the signed session cookie onto w.
func (m *SessionManager) SetCookie(w http.ResponseWriter, r *http.Request, userID string) error {
	token, err := m.Sign(userID)
	if err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(m.ttl.Seconds()),
		HttpOnly: true,
		Secure:   IsHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
	})
	return nil
}

// ClearCookie removes the session cookie from the browser.
func (m *SessionManager) ClearCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   IsHTTPSRequest(r),
		SameSite: http.SameSiteLaxMode,
	})
}

// UserIDFromRequest reads and validates the session cookie on r.
func (m *SessionManager) UserIDFromRequest(r *http.Request) (string, error) {
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil || cookie.Value == "" {
		return "", ErrInvalidSession
	}
	return m.Verify(cookie.Value)
}

func (m *SessionManager) computeMAC(data string) []byte {
	mac := hmac.New(sha256.New, m.secret)
	_, _ = mac.Write([]byte(data))
	return mac.Sum(nil)
}

// GenerateRandomHex returns n random bytes encoded as lowercase hex.
func GenerateRandomHex(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

// IsHTTPSRequest detects whether the client reached the app over HTTPS, accounting for reverse proxies.
func IsHTTPSRequest(r *http.Request) bool {
	if r.TLS != nil {
		return true
	}
	proto := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")))
	return proto == "https"
}
