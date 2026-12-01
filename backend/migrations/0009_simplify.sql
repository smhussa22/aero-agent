-- Removes the audit log and invitations. An incident keeps the values that made it open, and there is no team to invite anyone to.
ALTER TABLE incidents ADD COLUMN trigger_values jsonb NOT NULL DEFAULT '{}';

UPDATE incidents i SET trigger_values = a.details
FROM audit_log a
WHERE a.incident_id = i.id AND a.event = 'incident_opened' AND a.details IS NOT NULL;

DROP TABLE audit_log; -- takes its append-only triggers with it
DROP FUNCTION audit_log_immutable();
DROP TABLE invites;

-- Removes an organization and everything of its: hosts and their metrics, rules, incidents, actions, users and sessions.
CREATE OR REPLACE FUNCTION delete_org(p_org uuid) RETURNS void AS $$
BEGIN
    DELETE FROM metrics WHERE host_id IN (SELECT id FROM hosts WHERE org_id = p_org);
    DELETE FROM orgs WHERE id = p_org; -- cascades to the rest
END;
$$ LANGUAGE plpgsql;
