package api

import (
	"log/slog"
	"net/http"

	"github.com/smhussa22/aero-agent/backend/internal/auth"
	"github.com/smhussa22/aero-agent/backend/internal/store"
)

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r.Context())
	name, err := store.OrgName(r.Context(), s.pool, u.OrgID)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": u.ID, "email": u.Email, "role": u.Role, "org": map[string]string{"id": u.OrgID, "name": name}})
}

// handleDeleteOrg erases the organization and everything in it. The caller must type its exact name.
func (s *Server) handleDeleteOrg(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Confirm string `json:"confirm"`
	}
	if !decode(w, r, &in) {
		return
	}
	u := userFrom(r.Context())
	name, err := store.OrgName(r.Context(), s.pool, u.OrgID)
	if err != nil {
		fail(w, err)
		return
	}
	if in.Confirm != name {
		writeErr(w, http.StatusBadRequest, "type the organization's exact name to confirm")
		return
	}
	if err := store.DeleteOrg(r.Context(), s.pool, u.OrgID); err != nil {
		fail(w, err)
		return
	}
	slog.Info("organization deleted", "org", u.OrgID, "by", u.Email)
	http.SetCookie(w, &http.Cookie{Name: auth.SessionCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode})
	w.WriteHeader(http.StatusNoContent)
}
