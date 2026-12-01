package store

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrSignupClosed = errors.New("sign-up is closed on this server")
	ErrEmailTaken   = errors.New("that email address already belongs to an account")
	ErrBadEmail     = errors.New("that does not look like an email address")
	maxEmailLen     = 254
)

// Identity is what the identity provider vouched for. The email must already be verified by the provider.
type Identity struct {
	Issuer  string
	Subject string
	Email   string
	Name    string
}

func normalizeEmail(e string) (string, error) {
	e = strings.ToLower(strings.TrimSpace(e))
	if e == "" || len(e) > maxEmailLen {
		return "", ErrBadEmail
	}
	a, err := mail.ParseAddress(e)
	if err != nil || a.Address != e || strings.ContainsAny(e, " ,;<>") {
		return "", ErrBadEmail
	}
	return e, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// SignIn decides who a verified identity is, in this order:
//  1. an account already bound to this provider identity;
//  2. an older account with the same verified email, which is bound now;
//  3. a brand-new organization with this person as its admin, but only when signupOpen is true.
//
// Anything else is ErrSignupClosed. Access follows the verified email.
func SignIn(ctx context.Context, pool *pgxpool.Pool, id Identity, signupOpen bool) (User, error) {
	email, err := normalizeEmail(id.Email)
	if err != nil {
		return User{}, err
	}
	if id.Issuer == "" || id.Subject == "" {
		return User{}, errors.New("identity is missing its issuer or subject")
	}

	var u User
	err = withTx(ctx, pool, func(tx pgx.Tx) error {
		// 1. already known
		err := tx.QueryRow(ctx, `SELECT id::text, org_id::text, email, role FROM users WHERE idp_issuer = $1 AND idp_subject = $2`,
			id.Issuer, id.Subject).Scan(&u.ID, &u.OrgID, &u.Email, &u.Role)
		if err == nil {
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}

		// 2. an account that predates the provider, matched on the verified email and not yet bound
		err = tx.QueryRow(ctx, `UPDATE users SET idp_issuer = $1, idp_subject = $2
			WHERE email = $3 AND idp_subject IS NULL RETURNING id::text, org_id::text, email, role`,
			id.Issuer, id.Subject, email).Scan(&u.ID, &u.OrgID, &u.Email, &u.Role)
		if err == nil {
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}

		// 3. a fresh organization, only if the operator opened sign-up
		if !signupOpen {
			return ErrSignupClosed
		}
		name := strings.TrimSpace(id.Name)
		if name == "" {
			name = strings.SplitN(email, "@", 2)[0]
		}
		org := fmt.Sprintf("%s's servers", name)
		if len(org) > 80 {
			org = org[:80]
		}
		var orgID string
		if err := tx.QueryRow(ctx, "INSERT INTO orgs (name) VALUES ($1) RETURNING id::text", strings.ToValidUTF8(org, "")).Scan(&orgID); err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `INSERT INTO users (org_id, email, role, idp_issuer, idp_subject) VALUES ($1::uuid, $2, 'admin', $3, $4)
			RETURNING id::text, org_id::text, email, role`, orgID, email, id.Issuer, id.Subject).Scan(&u.ID, &u.OrgID, &u.Email, &u.Role)
		if isUniqueViolation(err) {
			return ErrEmailTaken
		}
		return err
	})
	return u, err
}

func withTx(ctx context.Context, pool *pgxpool.Pool, fn func(pgx.Tx) error) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// DeleteOrg erases the organization and all of its data,
func DeleteOrg(ctx context.Context, pool *pgxpool.Pool, orgID string) error {
	return withTx(ctx, pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "SELECT delete_org($1::uuid)", orgID)
		return err
	})
}

// OrgName returns an organization's name.
func OrgName(ctx context.Context, pool *pgxpool.Pool, orgID string) (string, error) {
	var name string
	err := pool.QueryRow(ctx, "SELECT name FROM orgs WHERE id = $1::uuid", orgID).Scan(&name)
	return name, err
}
