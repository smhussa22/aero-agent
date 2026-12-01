package api

import (
	"os/exec"
	"strings"
	"testing"
)

// install.sh validates its arguments before it checks for root or Linux, so these run anywhere.
// Exit 2 means rejected for bad input. Anything else means the arguments were accepted and the
// script moved on to its later checks (here: "run as root", exit 1, or a non-Linux refusal).
func TestInstallAllowRestartValidation(t *testing.T) {
	cases := []struct {
		name     string
		args     []string
		rejected bool
		message  string
	}{
		{"plain names", []string{"--ai", "--allow-restart", "nginx,postgresql"}, false, ""},
		{"service suffix", []string{"--ai", "--allow-restart", "nginx.service"}, false, ""},
		{"template unit", []string{"--ai", "--allow-restart", "getty@tty1"}, false, ""},
		{"shell metacharacter", []string{"--ai", "--allow-restart", "nginx;rm -rf /"}, true, "bad service name"},
		{"command substitution", []string{"--ai", "--allow-restart", "$(id)"}, true, "bad service name"},
		{"leading dash", []string{"--ai", "--allow-restart", "-bad"}, true, "bad service name"},
		{"glob must not expand", []string{"--ai", "--allow-restart", "*"}, true, "bad service name"},
		{"too long", []string{"--ai", "--allow-restart", strings.Repeat("a", 65)}, true, "bad service name"},
		{"without --ai", []string{"--allow-restart", "nginx"}, true, "--allow-restart needs --ai"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			args := append([]string{"install.sh", "--server", "https://example.invalid", "--code", "x"}, c.args...)
			out, err := exec.Command("sh", args...).CombinedOutput()
			exit := 0
			if ee, ok := err.(*exec.ExitError); ok {
				exit = ee.ExitCode()
			} else if err != nil {
				t.Fatal(err)
			}
			if c.rejected {
				if exit != 2 || !strings.Contains(string(out), c.message) {
					t.Fatalf("want exit 2 with %q, got exit %d: %s", c.message, exit, out)
				}
			} else if exit == 2 {
				t.Fatalf("arguments should be accepted, got: %s", out)
			}
		})
	}
}
