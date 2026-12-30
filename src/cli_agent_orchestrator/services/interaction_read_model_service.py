"""Bounded operator read model for durable work and interaction history.

The projection deliberately keeps workflow, queue/admission, runtime, and
result/delivery fields separate.  Rows are grouped only by durable identities:
workflow turn, workflow-without-a-turn, child assignment, standalone Inbox
message, recovery takeover, or runtime authority.
"""

from __future__ import annotations

import base64
import hashlib
import json
import sqlite3
from datetime import datetime
from typing import Any, Dict, Iterable, Literal, Optional
from unicodedata import normalize

from sqlalchemy import text

from cli_agent_orchestrator.clients import database

DEFAULT_CURRENT_PAGE_SIZE = 25
DEFAULT_HISTORY_PAGE_SIZE = 20
MAX_PAGE_SIZE = 50
MAX_QUERY_LENGTH = 200
InteractionType = Literal[
    "workflow_turn", "workflow", "effect", "delegation", "inbox", "recovery", "runtime_authority"
]

# Only reference the requested sources in the final UNION so a filtered
# history page can skip unrelated work (in particular effect ranking).
_ITEM_SOURCES: dict[InteractionType, tuple[str, ...]] = {
    "workflow_turn": ("workflow_turn_item_rows",),
    "workflow": ("workflow_shell_item_rows",),
    "effect": (
        "unresolved_authority_item_rows",
        "retired_effect_item_rows",
        "known_wait_effect_item_rows",
    ),
    "runtime_authority": (
        "provider_authority_item_rows",
        "writer_authority_item_rows",
        "runtime_item_rows",
    ),
    "delegation": ("assignment_item_rows",),
    "inbox": ("inbox_item_rows",),
    "recovery": ("recovery_item_rows",),
}


class SessionInteractionsDeleted(ValueError):
    """The requested Session was permanently deleted."""


def _validate_limit(limit: int) -> None:
    if isinstance(limit, bool) or not 1 <= limit <= MAX_PAGE_SIZE:
        raise ValueError(f"limit must be between 1 and {MAX_PAGE_SIZE}")


def _fold(value: str) -> str:
    return normalize("NFC", value).casefold()


def _history_contains(needle: str, *fields: Optional[str]) -> bool:
    """SQLite's built-in lower/LIKE only fold ASCII. Search each displayed field literally."""
    return any(field and needle in _fold(field) for field in fields)


def _scope_sql(
    session_ids: Iterable[str], terminal_id: Optional[str] = None
) -> tuple[str, str, Dict[str, Any]]:
    normalized = list(dict.fromkeys(str(value) for value in session_ids if value))
    if not normalized:
        return "0", "0", {}
    parameters: Dict[str, Any] = {}
    placeholders = []
    for index, value in enumerate(normalized):
        key = f"interaction_session_{index}"
        parameters[key] = value
        placeholders.append(f":{key}")
    values = ", ".join(placeholders)
    has_legacy = any(value.startswith("legacy:") for value in normalized)

    def clause(id_column: str, name_column: str) -> str:
        # Scope both sides of UNION ALL before SQLite materializes lifetimes.
        result = f"(t.session_id IN ({values})"
        if has_legacy:
            result += f" OR (t.session_id IS NULL AND 'legacy:' || t.{name_column} IN ({values}))"
        result += ")"
        if terminal_id:
            parameters["interaction_terminal_id"] = terminal_id
            result += f" AND t.{id_column} = :interaction_terminal_id"
        return result

    return clause("id", "tmux_session"), clause("terminal_id", "session_name"), parameters


def _projection_cte(
    session_ids: Iterable[str],
    terminal_id: Optional[str] = None,
    *,
    current_only: bool = False,
    counts_only: bool = False,
    history_candidate_filter: Optional[str] = None,
    interaction_type: Optional[InteractionType] = None,
) -> tuple[str, Dict[str, Any]]:
    live_scope, retired_scope, parameters = _scope_sql(session_ids, terminal_id)
    audit_retirement_scope = (
        " AND 1 = 0" if current_only else " AND audit.session_id = :interaction_session_0"
    )
    audit_terminal_scope = (
        " AND w.root_terminal_id = :interaction_terminal_id" if terminal_id else ""
    )
    current_effect_scope = (
        " AND effect.state IN ('claimed', 'indeterminate')"
        " AND resolution.id IS NULL AND resolved_effect.effect_id IS NULL"
        if current_only
        else ""
    )

    def item_source(name: str) -> str:
        if current_only:
            columns = "session_id, is_current" if counts_only else "*"
            return f"SELECT {columns} FROM {name} WHERE is_current = 1"
        if history_candidate_filter is not None:
            return (
                f"SELECT * FROM (SELECT * FROM {name} "
                f"WHERE is_current = 0{history_candidate_filter} "
                "ORDER BY created_at DESC, interaction_id DESC LIMIT :page_limit)"
            )
        return f"SELECT * FROM {name}"

    # Keep every UNION arm explicit.  Besides making the product DTO stable,
    # this prevents a raw-table/event contract from leaking into React.
    return (
        f"""
WITH terminal_lifetimes AS (
    SELECT t.id AS terminal_id,
           t.session_id, t.tmux_session,
           t.runtime_lifecycle, t.runtime_operation_kind,
           t.writer_authority_generation, t.last_active
    FROM terminals t
    WHERE {live_scope}
    UNION ALL
    SELECT t.terminal_id, t.session_id, t.session_name, 'exited', NULL, NULL, t.deleted_at
    FROM terminal_deletion_receipts t
    WHERE {retired_scope} AND NOT EXISTS (
        SELECT 1 FROM terminals current_terminal
        WHERE current_terminal.id = t.terminal_id
    )
), interaction_terminals AS MATERIALIZED (
    SELECT t.terminal_id,
           COALESCE(t.session_id, 'legacy:' || t.tmux_session) AS session_id,
           t.runtime_lifecycle, t.runtime_operation_kind,
           t.writer_authority_generation, t.last_active
    FROM terminal_lifetimes t
    WHERE NOT EXISTS (
        SELECT 1 FROM session_deletion_receipts receipt
        WHERE receipt.session_id = COALESCE(t.session_id, 'legacy:' || t.tmux_session)
    )
      AND NOT EXISTS (
        SELECT 1 FROM session_deletion_operations operation
        WHERE operation.session_id = COALESCE(t.session_id, 'legacy:' || t.tmux_session)
      )
), workflow_execution_authority AS MATERIALIZED (
    SELECT w.id AS workflow_id,
           CASE WHEN
"""
        + database.WORKFLOW_CURRENT_EXECUTION_AUTHORITY_SQL
        + """
           THEN 1 ELSE 0 END AS is_current
    FROM workflows w
    JOIN interaction_terminals terminals ON terminals.terminal_id = w.root_terminal_id
), provider_capacity AS (
    SELECT (SELECT COUNT(*) FROM provider_execution_leases) AS active_count,
           COALESCE((SELECT max_provider_executions FROM capacity_settings WHERE id = 1),
                    2147483647) AS execution_limit
), resolved_assignment_effects AS NOT MATERIALIZED (
    SELECT assignment.request_workflow_effect_id AS effect_id,
           CASE
             WHEN assignment.review_superseded_at IS NOT NULL THEN 'superseded'
             WHEN assignment.status IN ('result_acknowledged',
                                        'handoff_result_acknowledged')
               THEN 'acknowledged'
             ELSE 'delivered'
           END AS final_disposition
    FROM child_assignments assignment
    WHERE assignment.request_workflow_effect_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM delegation_results result
        WHERE result.child_assignment_id = assignment.id AND result.status = 'complete'
      )
      AND (
        assignment.status IN ('result_delivered', 'result_acknowledged',
                              'handoff_result_delivered',
                              'handoff_result_acknowledged')
        OR (assignment.status = 'result_superseded'
            AND assignment.review_superseded_at IS NOT NULL)
      )
), effect_ranked AS (
    SELECT effect.workflow_id, effect.workflow_turn_id, effect.effect_kind, effect.state,
           resolution.outcome AS resolution_outcome,
           resolution.reason_code AS resolution_reason_code,
           ROW_NUMBER() OVER (
             PARTITION BY effect.workflow_id, effect.workflow_turn_id
             ORDER BY CASE effect.state WHEN 'indeterminate' THEN 0 WHEN 'claimed' THEN 1
                                        ELSE 2 END,
                      effect.id DESC
           ) AS effect_rank,
           SUM(CASE WHEN effect.state IN ('claimed', 'indeterminate')
                         AND resolution.id IS NULL
                         AND resolved_effect.effect_id IS NULL
                    THEN 1 ELSE 0 END)
             OVER (PARTITION BY effect.workflow_id, effect.workflow_turn_id)
             AS unresolved_effect_count
    FROM interaction_terminals et
    CROSS JOIN workflows ew ON ew.root_terminal_id = et.terminal_id
    CROSS JOIN workflow_effects effect ON effect.workflow_id = ew.id
    LEFT JOIN workflow_effect_resolutions resolution
      ON resolution.workflow_effect_id = effect.id
    LEFT JOIN resolved_assignment_effects resolved_effect
      ON resolved_effect.effect_id = effect.id
    WHERE 1 = 1
      AND NOT (effect.effect_kind = 'await_handoff'
               AND effect.state IN ('completed', 'rejected',
                                    'wait_timeout', 'wait_retryable'))
"""
        + current_effect_scope
        + """
), workflow_turn_facts AS (
    SELECT wt.id, wt.workflow_id, wt.kind, wt.payload, wt.state, wt.queue_reason,
           wt.provider_reconnect_requested_at, wt.provider_outcome_code,
           wt.provider_outcome_detail, wt.inbox_message_id, wt.superseded_by_turn_id,
           wt.superseded_at, wt.created_at, wt.updated_at,
           w.root_terminal_id, w.status AS workflow_status,
           w.terminal_reason AS workflow_reason, terminals.session_id,
           workflow_authority.is_current AS workflow_execution_current,
           inbox.sender_id AS inbox_sender_id, inbox.kind AS inbox_kind,
           origin.parent_terminal_id AS assigning_terminal_id,
           inbox.status AS inbox_status,
           CASE WHEN receipt.id IS NOT NULL THEN 1 ELSE 0 END AS receipt_exists,
           CASE WHEN wt.state IN ('queued', 'claimed')
                  OR (wt.state = 'sent' AND receipt.id IS NULL)
                THEN 1 ELSE 0 END AS transport_unresolved,
           CASE WHEN w.active_turn_id = wt.id THEN 1 ELSE 0 END AS is_active_turn,
           CASE WHEN lease.workflow_turn_id IS NOT NULL THEN 1 ELSE 0 END
             AS provider_execution_active,
           ranked_effect.effect_kind, ranked_effect.state AS effect_state,
           ranked_effect.resolution_outcome AS effect_resolution_outcome,
           ranked_effect.resolution_reason_code AS effect_resolution_reason_code,
           COALESCE(ranked_effect.unresolved_effect_count, 0) AS unresolved_effect_count,
           0 AS workflow_turn_count, 0 AS superseded_turn_count
    FROM workflow_turns wt
    JOIN workflows w ON w.id = wt.workflow_id
    JOIN workflow_execution_authority workflow_authority
      ON workflow_authority.workflow_id = w.id
    JOIN interaction_terminals terminals ON terminals.terminal_id = w.root_terminal_id
    LEFT JOIN inbox ON inbox.id = wt.inbox_message_id
    LEFT JOIN child_assignments origin
      ON origin.child_workflow_turn_id = wt.id
     AND origin.child_workflow_id = wt.workflow_id
     AND origin.child_terminal_id = w.root_terminal_id
    LEFT JOIN workflow_turn_receipts receipt
      ON receipt.workflow_turn_id = wt.id AND receipt.receiver_terminal_id = w.root_terminal_id
    LEFT JOIN provider_execution_leases lease ON lease.workflow_turn_id = wt.id
    LEFT JOIN effect_ranked ranked_effect
      ON ranked_effect.workflow_id = wt.workflow_id
     AND ranked_effect.workflow_turn_id = wt.id AND ranked_effect.effect_rank = 1
), workflow_turn_item_rows AS NOT MATERIALIZED (
    SELECT 'workflow-turn:' || printf('%020d', facts.id) AS interaction_id,
           facts.session_id, 'workflow_turn' AS interaction_type, facts.kind AS task_type,
           CASE
             WHEN facts.inbox_kind = 'delegation_result_notice' THEN 'child_result'
             WHEN facts.inbox_sender_id = 'ui' THEN 'operator'
             WHEN facts.inbox_sender_id IS NOT NULL THEN 'inbox'
             WHEN facts.assigning_terminal_id IS NOT NULL THEN 'agent'
             WHEN facts.kind = 'external_input' THEN 'operator'
             WHEN facts.kind LIKE '%reconnect%' OR facts.kind = 'execution_resume' THEN 'recovery'
             ELSE 'system'
           END AS source_kind,
           COALESCE(facts.inbox_sender_id, facts.assigning_terminal_id, facts.root_terminal_id)
             AS source_terminal_id,
           facts.root_terminal_id AS target_terminal_id,
           SUBSTR(COALESCE(facts.payload, ''), 1, 1200) AS input_preview,
           facts.created_at, facts.updated_at,
           CASE
             WHEN facts.workflow_execution_current = 1
              AND facts.transport_unresolved = 1
              AND facts.superseded_by_turn_id IS NULL THEN 1
             WHEN facts.workflow_execution_current = 1
              AND facts.superseded_by_turn_id IS NULL
              AND (facts.inbox_status = 'pending'
                   OR facts.unresolved_effect_count > 0
                   OR facts.provider_execution_active = 1
                   OR (facts.is_active_turn = 1
                       AND facts.provider_reconnect_requested_at IS NOT NULL)) THEN 1
             ELSE 0
           END AS is_current,
           CASE
             WHEN facts.provider_execution_active = 1 THEN 'executing'
             WHEN facts.workflow_status = 'owner_gate'
              AND facts.transport_unresolved = 1
               THEN 'owner_gate'
             ELSE facts.state
           END AS queue_state,
           CASE
             WHEN facts.provider_execution_active = 1 THEN 'current_provider_turn'
             WHEN facts.inbox_status = 'pending' THEN 'delivery'
             WHEN facts.effect_state = 'indeterminate' THEN 'indeterminate_effect'
             WHEN facts.effect_state = 'claimed' THEN 'claimed_effect'
             WHEN facts.workflow_status = 'owner_gate'
              AND facts.transport_unresolved = 1
               THEN 'owner_gate'
             WHEN facts.is_active_turn = 1
              AND facts.provider_reconnect_requested_at IS NOT NULL
               THEN 'reconnect'
             WHEN facts.queue_reason LIKE '%RECONNECT%'
              AND facts.transport_unresolved = 1
               THEN 'reconnect'
             WHEN facts.queue_reason = 'RESOURCE_HEALTH_REJECTED'
              AND facts.transport_unresolved = 1
               THEN 'resource_health'
             WHEN facts.queue_reason IN ('TERMINAL_RUNTIME_OPERATION_BUSY',
                                         'TERMINAL_RUNTIME_RECONNECT_PENDING')
              AND facts.transport_unresolved = 1
               THEN 'writer_recovery_authority'
             WHEN facts.state = 'sent' AND facts.receipt_exists = 0 THEN 'admission'
             WHEN facts.state = 'queued'
              AND capacity.active_count >= capacity.execution_limit THEN 'provider_capacity'
             WHEN facts.state IN ('queued', 'claimed') THEN 'workflow_continuation'
             ELSE NULL
           END AS wait_reason,
           CASE WHEN facts.inbox_status = 'pending' OR facts.transport_unresolved = 1
                THEN 1 ELSE 0 END AS admission_pending,
           facts.workflow_id, facts.id AS workflow_turn_id, facts.workflow_status,
           facts.workflow_reason, facts.state AS turn_state, facts.kind AS turn_kind,
           facts.provider_outcome_code, facts.provider_outcome_detail,
           facts.effect_kind, facts.effect_state, facts.effect_resolution_outcome,
           facts.effect_resolution_reason_code, facts.workflow_turn_count,
           facts.superseded_turn_count, NULL AS assignment_id, NULL AS result_id,
           NULL AS result_status, NULL AS result_summary, 0 AS result_available,
           NULL AS delivery_status, 0 AS delivery_pending,
           CASE
             WHEN facts.superseded_by_turn_id IS NOT NULL THEN 'superseded'
             WHEN facts.workflow_status = 'owner_gate'
              AND facts.workflow_execution_current = 0 THEN 'superseded'
             WHEN facts.workflow_status = 'cancelled' OR facts.state = 'cancelled'
               THEN 'cancelled'
             WHEN facts.workflow_status = 'terminal' THEN 'completed'
             WHEN facts.state = 'sent' AND facts.receipt_exists = 1
              AND facts.inbox_status IS NOT 'pending'
              AND facts.unresolved_effect_count = 0
              AND facts.provider_execution_active = 0
              AND NOT (facts.is_active_turn = 1
                       AND facts.provider_reconnect_requested_at IS NOT NULL)
               THEN 'processed'
             ELSE NULL
           END AS final_disposition,
           CAST(facts.id AS TEXT) AS diagnostic_id
    FROM workflow_turn_facts facts CROSS JOIN provider_capacity capacity
), workflow_shell_item_rows AS NOT MATERIALIZED (
    SELECT 'workflow:' || printf('%020d', w.id) AS interaction_id,
           terminals.session_id, 'workflow' AS interaction_type, 'workflow' AS task_type,
           'system' AS source_kind, w.root_terminal_id AS source_terminal_id,
           w.root_terminal_id AS target_terminal_id, '' AS input_preview,
           w.created_at, w.updated_at,
           workflow_authority.is_current,
           w.status AS queue_state,
           CASE WHEN workflow_authority.is_current = 1 AND w.status = 'owner_gate'
                  THEN 'owner_gate'
                WHEN workflow_authority.is_current = 1 AND w.status = 'open'
                  THEN 'workflow_continuation'
                ELSE NULL END AS wait_reason,
           0 AS admission_pending, w.id AS workflow_id, NULL AS workflow_turn_id,
           w.status AS workflow_status, w.terminal_reason AS workflow_reason,
           NULL AS turn_state, NULL AS turn_kind, NULL AS provider_outcome_code,
           NULL AS provider_outcome_detail, NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending,
           CASE WHEN w.status = 'cancelled' THEN 'cancelled'
                WHEN w.status = 'terminal' THEN 'completed'
                WHEN w.status = 'owner_gate' AND workflow_authority.is_current = 0
                  THEN 'superseded'
                ELSE NULL END AS final_disposition,
           CAST(w.id AS TEXT) AS diagnostic_id
    FROM workflows w
    JOIN workflow_execution_authority workflow_authority
      ON workflow_authority.workflow_id = w.id
    JOIN interaction_terminals terminals ON terminals.terminal_id = w.root_terminal_id
    WHERE NOT EXISTS (SELECT 1 FROM workflow_turns wt WHERE wt.workflow_id = w.id)
       OR (w.status IN ('open', 'owner_gate') AND NOT EXISTS (
         SELECT 1 FROM workflow_turns wt
         LEFT JOIN inbox linked_inbox ON linked_inbox.id = wt.inbox_message_id
         LEFT JOIN workflow_turn_receipts linked_receipt
           ON linked_receipt.workflow_turn_id = wt.id
          AND linked_receipt.receiver_terminal_id = w.root_terminal_id
         LEFT JOIN provider_execution_leases linked_lease
           ON linked_lease.workflow_turn_id = wt.id
         WHERE wt.workflow_id = w.id AND (
           ((wt.state IN ('queued', 'claimed')
             OR (wt.state = 'sent' AND linked_receipt.id IS NULL))
             AND wt.superseded_by_turn_id IS NULL)
           OR linked_inbox.status = 'pending'
           OR linked_lease.workflow_turn_id IS NOT NULL
           OR (w.active_turn_id = wt.id
               AND wt.provider_reconnect_requested_at IS NOT NULL)
           OR EXISTS (
             SELECT 1 FROM workflow_effects linked_effect
             LEFT JOIN workflow_effect_resolutions linked_resolution
               ON linked_resolution.workflow_effect_id = linked_effect.id
             LEFT JOIN resolved_assignment_effects linked_assignment_resolution
               ON linked_assignment_resolution.effect_id = linked_effect.id
             WHERE linked_effect.workflow_id = w.id
               AND linked_effect.workflow_turn_id = wt.id
               AND linked_effect.state IN ('claimed', 'indeterminate')
               AND linked_resolution.id IS NULL
               AND linked_assignment_resolution.effect_id IS NULL
           )
         )
       ))
), effect_authority_sessions AS MATERIALIZED (
    SELECT DISTINCT effect.id AS effect_id, terminals.session_id
    FROM workflow_effects effect
    LEFT JOIN workflows declared_workflow
      ON declared_workflow.id = effect.workflow_id
    LEFT JOIN workflow_turns linked_turn
      ON linked_turn.id = effect.workflow_turn_id
    LEFT JOIN workflows turn_workflow
      ON turn_workflow.id = linked_turn.workflow_id
    JOIN interaction_terminals terminals
      ON terminals.terminal_id = declared_workflow.root_terminal_id
      OR terminals.terminal_id = turn_workflow.root_terminal_id
    WHERE effect.state IN ('claimed', 'indeterminate')
), unresolved_authority_item_rows AS NOT MATERIALIZED (
    SELECT 'effect:' || printf('%020d', effect.id) AS interaction_id,
           scoped.session_id, 'effect' AS interaction_type,
           effect.effect_kind AS task_type, 'system' AS source_kind,
           COALESCE(w.root_terminal_id, linked_workflow.root_terminal_id)
             AS source_terminal_id,
           COALESCE(w.root_terminal_id, linked_workflow.root_terminal_id)
             AS target_terminal_id, '' AS input_preview,
           effect.created_at,
           COALESCE(resolution.created_at, effect.updated_at) AS updated_at,
           CASE WHEN resolution.id IS NOT NULL
                     OR resolved_effect.effect_id IS NOT NULL THEN 0
                WHEN w.status IN ('terminal', 'cancelled')
                       AND w.active_turn_id = wt.id
                       AND wt.state IN ('finished', 'cancelled')
                       AND wt.queue_reason = 'PROVIDER_EXECUTION_RUNTIME_EXIT_RECONCILED'
                THEN 0 ELSE 1 END AS is_current,
           effect.state AS queue_state,
           CASE WHEN resolution.id IS NOT NULL
                     OR resolved_effect.effect_id IS NOT NULL THEN NULL
                WHEN w.status IN ('terminal', 'cancelled')
                       AND w.active_turn_id = wt.id
                       AND wt.state IN ('finished', 'cancelled')
                       AND wt.queue_reason = 'PROVIDER_EXECUTION_RUNTIME_EXIT_RECONCILED'
                  THEN NULL
                WHEN effect.state = 'indeterminate' THEN 'indeterminate_effect'
                ELSE 'claimed_effect' END AS wait_reason,
           CASE WHEN resolution.id IS NOT NULL
                     OR resolved_effect.effect_id IS NOT NULL THEN 0
                WHEN w.status IN ('terminal', 'cancelled')
                       AND w.active_turn_id = wt.id
                       AND wt.state IN ('finished', 'cancelled')
                       AND wt.queue_reason = 'PROVIDER_EXECUTION_RUNTIME_EXIT_RECONCILED'
                THEN 0 ELSE 1 END AS admission_pending, effect.workflow_id,
           effect.workflow_turn_id, w.status AS workflow_status,
           w.terminal_reason AS workflow_reason, wt.state AS turn_state,
           wt.kind AS turn_kind, wt.provider_outcome_code,
           wt.provider_outcome_detail, effect.effect_kind, effect.state AS effect_state,
           resolution.outcome AS effect_resolution_outcome,
           resolution.reason_code AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending,
           CASE WHEN resolution.id IS NOT NULL THEN resolution.outcome
                WHEN resolved_effect.effect_id IS NOT NULL
                  THEN resolved_effect.final_disposition
                WHEN w.status IN ('terminal', 'cancelled')
                       AND w.active_turn_id = wt.id
                       AND wt.state IN ('finished', 'cancelled')
                       AND wt.queue_reason = 'PROVIDER_EXECUTION_RUNTIME_EXIT_RECONCILED'
                THEN 'provider_runtime_exited_indeterminate' ELSE NULL END
             AS final_disposition,
           CAST(effect.id AS TEXT) AS diagnostic_id
    FROM effect_authority_sessions scoped
    JOIN workflow_effects effect ON effect.id = scoped.effect_id
    LEFT JOIN workflow_effect_resolutions resolution
      ON resolution.workflow_effect_id = effect.id
    LEFT JOIN workflows w ON w.id = effect.workflow_id
    LEFT JOIN workflow_turns linked_turn ON linked_turn.id = effect.workflow_turn_id
    LEFT JOIN workflows linked_workflow ON linked_workflow.id = linked_turn.workflow_id
    LEFT JOIN workflow_turns wt
      ON wt.id = effect.workflow_turn_id
     AND wt.workflow_id = effect.workflow_id
    LEFT JOIN workflow_execution_authority workflow_authority
      ON workflow_authority.workflow_id = w.id
    LEFT JOIN resolved_assignment_effects resolved_effect
      ON resolved_effect.effect_id = effect.id
    WHERE effect.state IN ('claimed', 'indeterminate')
      AND (resolution.id IS NOT NULL
           OR resolved_effect.effect_id IS NOT NULL
           OR w.id IS NULL OR wt.id IS NULL
           OR w.status IN ('terminal', 'cancelled')
           OR workflow_authority.is_current = 0
           OR wt.superseded_by_turn_id IS NOT NULL)
), retired_effect_item_rows AS NOT MATERIALIZED (
    SELECT 'effect:' || printf('%020d', effect.id) AS interaction_id,
           audit.session_id, 'effect' AS interaction_type,
           effect.effect_kind AS task_type, 'system' AS source_kind,
           w.root_terminal_id AS source_terminal_id,
           w.root_terminal_id AS target_terminal_id, '' AS input_preview,
           effect.created_at, audit.created_at AS updated_at, 0 AS is_current,
           effect.state AS queue_state, NULL AS wait_reason,
           0 AS admission_pending, effect.workflow_id,
           effect.workflow_turn_id, w.status AS workflow_status,
           w.terminal_reason AS workflow_reason, wt.state AS turn_state,
           wt.kind AS turn_kind, wt.provider_outcome_code,
           wt.provider_outcome_detail, effect.effect_kind, effect.state AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending,
           'operator_retired_unknown_outcome' AS final_disposition,
           CAST(effect.id AS TEXT) AS diagnostic_id
    FROM session_deletion_cancellation_audit audit
    JOIN workflow_effects effect ON effect.id = CAST(audit.item_id AS INTEGER)
    JOIN workflows w ON w.id = effect.workflow_id
    JOIN workflow_turns wt
      ON wt.id = effect.workflow_turn_id
     AND wt.workflow_id = effect.workflow_id
    WHERE audit.item_kind = 'workflow_effect'
      AND audit.final_state = 'operator_retired_indeterminate'
      AND audit.reason_code = 'OPERATOR_RETIRED_UNKNOWN_OUTCOME'
"""
        + audit_retirement_scope
        + audit_terminal_scope
        + """
), known_wait_effect_item_rows AS NOT MATERIALIZED (
    SELECT 'effect:' || printf('%020d', effect.id) AS interaction_id,
           terminals.session_id, 'effect' AS interaction_type,
           effect.effect_kind AS task_type, 'system' AS source_kind,
           w.root_terminal_id AS source_terminal_id,
           w.root_terminal_id AS target_terminal_id, '' AS input_preview,
           effect.created_at, effect.updated_at, 0 AS is_current,
           effect.state AS queue_state, NULL AS wait_reason,
           0 AS admission_pending, effect.workflow_id,
           effect.workflow_turn_id, w.status AS workflow_status,
           w.terminal_reason AS workflow_reason, wt.state AS turn_state,
           wt.kind AS turn_kind, wt.provider_outcome_code,
           wt.provider_outcome_detail, effect.effect_kind, effect.state AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending,
           CASE effect.state
             WHEN 'wait_timeout' THEN 'wait_slice_expired'
             WHEN 'wait_retryable' THEN 'wait_retryable'
             WHEN 'completed' THEN 'completed'
             ELSE 'failed'
           END AS final_disposition,
           CAST(effect.id AS TEXT) AS diagnostic_id
    FROM interaction_terminals terminals
    CROSS JOIN workflows w ON w.root_terminal_id = terminals.terminal_id
    CROSS JOIN workflow_turns wt ON wt.workflow_id = w.id
    CROSS JOIN workflow_effects effect
      ON effect.workflow_id = w.id
     AND effect.workflow_turn_id = wt.id
    WHERE (
        (effect.effect_kind = 'await_handoff'
         AND effect.state IN ('completed', 'rejected', 'wait_timeout', 'wait_retryable'))
        OR
        (effect.effect_kind = 'handoff'
         AND effect.state IN ('wait_timeout', 'wait_retryable'))
      )
      AND effect.mirrored_from_effect_id IS NULL
), provider_authority_item_rows AS NOT MATERIALIZED (
    SELECT 'provider:' || lease.terminal_id || ':' || printf('%020d', wt.id)
             AS interaction_id,
           terminals.session_id, 'runtime_authority' AS interaction_type,
           'provider_execution' AS task_type, 'system' AS source_kind,
           lease.terminal_id AS source_terminal_id,
           lease.terminal_id AS target_terminal_id, '' AS input_preview,
           lease.acquired_at AS created_at, lease.acquired_at AS updated_at,
           1 AS is_current, 'executing' AS queue_state,
           'current_provider_turn' AS wait_reason, 0 AS admission_pending,
           wt.workflow_id, wt.id AS workflow_turn_id, w.status AS workflow_status,
           w.terminal_reason AS workflow_reason, wt.state AS turn_state,
           wt.kind AS turn_kind, wt.provider_outcome_code,
           wt.provider_outcome_detail, NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending, NULL AS final_disposition,
           CAST(wt.id AS TEXT) AS diagnostic_id
    FROM provider_execution_leases lease
    JOIN workflow_turns wt ON wt.id = lease.workflow_turn_id
    JOIN workflows w ON w.id = wt.workflow_id
    JOIN workflow_execution_authority workflow_authority
      ON workflow_authority.workflow_id = w.id
    JOIN interaction_terminals terminals ON terminals.terminal_id = lease.terminal_id
    WHERE w.status IN ('terminal', 'cancelled')
       OR wt.superseded_by_turn_id IS NOT NULL
       OR workflow_authority.is_current = 0
), writer_authority_item_rows AS NOT MATERIALIZED (
    SELECT 'writer:' || terminals.terminal_id AS interaction_id,
           terminals.session_id, 'runtime_authority' AS interaction_type,
           'writer_authority' AS task_type, 'system' AS source_kind,
           terminals.terminal_id AS source_terminal_id,
           terminals.terminal_id AS target_terminal_id, '' AS input_preview,
           lease.created_at, lease.created_at AS updated_at, 1 AS is_current,
           'writer_authority' AS queue_state,
           'writer_recovery_authority' AS wait_reason, 0 AS admission_pending,
           NULL AS workflow_id, NULL AS workflow_turn_id,
           NULL AS workflow_status, NULL AS workflow_reason,
           NULL AS turn_state, NULL AS turn_kind, NULL AS provider_outcome_code,
           NULL AS provider_outcome_detail, NULL AS effect_kind,
           NULL AS effect_state, NULL AS effect_resolution_outcome,
           NULL AS effect_resolution_reason_code, 0 AS workflow_turn_count,
           0 AS superseded_turn_count, NULL AS assignment_id,
           NULL AS result_id, NULL AS result_status, NULL AS result_summary,
           0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending, NULL AS final_disposition,
           lease.canonical_worktree AS diagnostic_id
    FROM interaction_terminals terminals
    JOIN worktree_writer_leases lease ON lease.terminal_id = terminals.terminal_id
    WHERE terminals.runtime_lifecycle = 'exited'
), assignment_sessions AS (
    SELECT DISTINCT ca.id AS assignment_id, terminals.session_id
    FROM interaction_terminals terminals
    CROSS JOIN child_assignments ca
      ON ca.parent_terminal_id = terminals.terminal_id OR ca.child_terminal_id = terminals.terminal_id
), assignment_item_rows AS NOT MATERIALIZED (
    SELECT 'assignment:' || printf('%020d', ca.id) AS interaction_id,
           scoped.session_id, 'delegation' AS interaction_type,
           COALESCE(result.delegation_kind,
             CASE WHEN ca.status LIKE 'handoff_%' THEN 'handoff' ELSE 'assign' END) AS task_type,
           'agent' AS source_kind, ca.parent_terminal_id AS source_terminal_id,
           ca.child_terminal_id AS target_terminal_id,
           SUBSTR(COALESCE(child_turn.payload, ''), 1, 1200) AS input_preview,
           ca.created_at,
           MAX(COALESCE(ca.updated_at, ca.created_at), COALESCE(attempt.updated_at, ''),
               COALESCE(result.updated_at, '')) AS updated_at,
           CASE WHEN ca.review_superseded_at IS NULL AND (
             ca.status IN (
               'awaiting_result', 'result_queued', 'result_delivered', 'result_failed',
               'handoff_awaiting_result', 'handoff_recovery_awaiting_result',
               'handoff_direct_result_claimed', 'handoff_result_queued',
               'handoff_result_delivered', 'handoff_result_failed'
             ) OR result_notice.status = 'pending'
           ) THEN 1 ELSE 0 END AS is_current,
           COALESCE(attempt.state, ca.status) AS queue_state,
           CASE
             WHEN ca.review_superseded_at IS NOT NULL THEN NULL
             WHEN attempt.state = 'recovery_scheduled' THEN 'recovery'
             WHEN attempt.state IN ('prompt_delivery_scheduled',
                                    'prompt_delivery_acknowledged') THEN 'admission'
             WHEN attempt.state IN ('fence_pending', 'fence_claimed')
               THEN 'writer_recovery_authority'
             WHEN ca.status IN ('awaiting_result', 'handoff_awaiting_result') THEN 'child_result'
             WHEN ca.status = 'handoff_recovery_awaiting_result' THEN 'reconnect'
             WHEN result_notice.status = 'pending' THEN 'delivery'
             WHEN ca.status IN ('result_queued', 'handoff_result_queued',
                                'result_failed', 'handoff_result_failed',
                                'handoff_direct_result_claimed') THEN 'delivery'
             WHEN ca.status IN ('result_delivered', 'handoff_result_delivered')
               THEN 'acknowledgement'
             ELSE NULL
           END AS wait_reason,
           CASE WHEN attempt.state IN (
             'prompt_delivery_scheduled', 'prompt_delivery_acknowledged',
             'recovery_scheduled', 'fence_pending', 'fence_claimed'
           ) THEN 1 ELSE 0 END AS admission_pending,
           ca.request_workflow_id AS workflow_id,
           ca.request_workflow_turn_id AS workflow_turn_id,
           request_workflow.status AS workflow_status,
           COALESCE(attempt.reason_code, request_workflow.terminal_reason) AS workflow_reason,
           NULL AS turn_state, NULL AS turn_kind, NULL AS provider_outcome_code,
           NULL AS provider_outcome_detail, NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count, ca.id AS assignment_id,
           result.id AS result_id, result.status AS result_status,
           CASE WHEN result.content_purged_at IS NULL AND json_valid(result.document_json)
                THEN SUBSTR(json_extract(result.document_json, '$.summary'), 1, 500)
                ELSE NULL END AS result_summary,
           CASE WHEN result.content_purged_at IS NULL AND json_valid(result.document_json)
                THEN 1 ELSE 0 END AS result_available,
           ca.status AS delivery_status,
           CASE WHEN ca.review_superseded_at IS NOT NULL THEN 0
                WHEN result_notice.status = 'pending' OR ca.status IN (
                  'result_queued', 'result_delivered', 'result_failed',
                  'handoff_direct_result_claimed', 'handoff_result_queued',
                  'handoff_result_delivered', 'handoff_result_failed'
                ) THEN 1 ELSE 0 END AS delivery_pending,
           CASE
             WHEN ca.review_superseded_at IS NOT NULL OR ca.status = 'result_superseded'
               THEN 'superseded'
             WHEN ca.status IN ('result_acknowledged', 'handoff_result_acknowledged')
               THEN 'acknowledged'
             WHEN ca.status = 'fenced' THEN 'failed'
             WHEN ca.status = 'cancelled' THEN 'cancelled'
             ELSE NULL
           END AS final_disposition,
           COALESCE(ca.attempt_id, CAST(ca.id AS TEXT)) AS diagnostic_id
    FROM assignment_sessions scoped
    JOIN child_assignments ca ON ca.id = scoped.assignment_id
    LEFT JOIN delegation_results result ON result.child_assignment_id = ca.id
    LEFT JOIN managed_attempt_lifecycle attempt ON attempt.assignment_id = ca.id
    LEFT JOIN inbox result_notice ON result_notice.id = ca.result_message_id
    LEFT JOIN workflows request_workflow ON request_workflow.id = ca.request_workflow_id
    LEFT JOIN workflow_turns child_turn ON child_turn.id = ca.child_workflow_turn_id
), inbox_sessions AS (
    SELECT DISTINCT inbox.id AS inbox_id, terminals.session_id
    FROM interaction_terminals terminals
    CROSS JOIN inbox ON inbox.sender_id = terminals.terminal_id OR inbox.receiver_id = terminals.terminal_id
    WHERE NOT EXISTS (
        SELECT 1 FROM delegation_results result WHERE result.id = inbox.result_id
      )
      AND (
        NOT EXISTS (SELECT 1 FROM workflow_turns wt WHERE wt.inbox_message_id = inbox.id)
        OR (
          inbox.status = 'pending' AND EXISTS (
            SELECT 1 FROM workflow_turns wt
            JOIN workflows w ON w.id = wt.workflow_id
            JOIN workflow_execution_authority workflow_authority
              ON workflow_authority.workflow_id = w.id
            WHERE wt.inbox_message_id = inbox.id
              AND (w.status IN ('terminal', 'cancelled')
                   OR workflow_authority.is_current = 0
                   OR wt.superseded_by_turn_id IS NOT NULL)
          )
        )
      )
), inbox_item_rows AS NOT MATERIALIZED (
    SELECT 'inbox:' || printf('%020d', inbox.id) AS interaction_id,
           scoped.session_id, 'inbox' AS interaction_type, inbox.kind AS task_type,
           CASE WHEN inbox.sender_id = 'ui' THEN 'operator' ELSE 'agent' END AS source_kind,
           inbox.sender_id AS source_terminal_id, inbox.receiver_id AS target_terminal_id,
           SUBSTR(inbox.message, 1, 1200) AS input_preview,
           inbox.created_at, inbox.created_at AS updated_at,
           CASE WHEN inbox.status = 'pending' THEN 1 ELSE 0 END AS is_current,
           inbox.status AS queue_state,
           CASE WHEN inbox.status = 'pending' THEN 'delivery' ELSE NULL END AS wait_reason,
           CASE WHEN inbox.status = 'pending' THEN 1 ELSE 0 END AS admission_pending,
           NULL AS workflow_id, NULL AS workflow_turn_id, NULL AS workflow_status,
           NULL AS workflow_reason, NULL AS turn_state, NULL AS turn_kind,
           NULL AS provider_outcome_code, NULL AS provider_outcome_detail,
           NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count,
           0 AS superseded_turn_count, NULL AS assignment_id, NULL AS result_id,
           NULL AS result_status, NULL AS result_summary, 0 AS result_available,
           inbox.status AS delivery_status,
           CASE WHEN inbox.status = 'pending' THEN 1 ELSE 0 END AS delivery_pending,
           CASE WHEN inbox.status IN ('delivered', 'failed', 'superseded')
                THEN inbox.status ELSE NULL END AS final_disposition,
           CAST(inbox.id AS TEXT) AS diagnostic_id
    FROM inbox_sessions scoped JOIN inbox ON inbox.id = scoped.inbox_id
), recovery_sessions AS (
    SELECT DISTINCT recovery.id AS recovery_id, terminals.session_id
    FROM interaction_terminals terminals
    CROSS JOIN recovery_takeovers recovery
      ON recovery.old_terminal_id = terminals.terminal_id OR recovery.new_terminal_id = terminals.terminal_id
), recovery_item_rows AS NOT MATERIALIZED (
    SELECT 'recovery:' || recovery.id || ':' || scoped.session_id AS interaction_id,
           scoped.session_id, 'recovery' AS interaction_type,
           'recovery_takeover' AS task_type, 'system' AS source_kind,
           recovery.old_terminal_id AS source_terminal_id,
           recovery.new_terminal_id AS target_terminal_id,
           '' AS input_preview, recovery.created_at, recovery.updated_at,
           CASE WHEN recovery.state IN ('claimed', 'fenced', 'dispatching', 'admitted')
                THEN 1 ELSE 0 END AS is_current,
           recovery.state AS queue_state,
           CASE WHEN recovery.state IN ('claimed', 'fenced', 'dispatching', 'admitted')
                THEN 'writer_recovery_authority' ELSE NULL END AS wait_reason,
           CASE WHEN recovery.state IN ('claimed', 'fenced', 'dispatching')
                THEN 1 ELSE 0 END AS admission_pending,
           NULL AS workflow_id, NULL AS workflow_turn_id, NULL AS workflow_status,
           recovery.failure_reason AS workflow_reason, NULL AS turn_state,
           NULL AS turn_kind, NULL AS provider_outcome_code,
           NULL AS provider_outcome_detail, NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count, 0 AS superseded_turn_count,
           NULL AS assignment_id, NULL AS result_id, NULL AS result_status,
           NULL AS result_summary, 0 AS result_available, NULL AS delivery_status,
           0 AS delivery_pending,
           CASE WHEN recovery.state IN ('completed', 'failed') THEN recovery.state
                ELSE NULL END AS final_disposition,
           recovery.id AS diagnostic_id
    FROM recovery_sessions scoped
    JOIN recovery_takeovers recovery ON recovery.id = scoped.recovery_id
), runtime_item_rows AS NOT MATERIALIZED (
    SELECT 'runtime:' || terminals.terminal_id AS interaction_id, terminals.session_id,
           'runtime_authority' AS interaction_type,
           COALESCE(terminals.runtime_operation_kind, 'runtime_recovery') AS task_type,
           'system' AS source_kind, terminals.terminal_id AS source_terminal_id,
           terminals.terminal_id AS target_terminal_id, '' AS input_preview,
           terminals.last_active AS created_at, terminals.last_active AS updated_at,
           1 AS is_current,
           CASE WHEN terminals.runtime_operation_kind IS NOT NULL
                THEN terminals.runtime_operation_kind ELSE terminals.runtime_lifecycle END
             AS queue_state,
           'writer_recovery_authority' AS wait_reason, 1 AS admission_pending,
           NULL AS workflow_id, NULL AS workflow_turn_id, NULL AS workflow_status,
           NULL AS workflow_reason, NULL AS turn_state, NULL AS turn_kind,
           NULL AS provider_outcome_code, NULL AS provider_outcome_detail,
           NULL AS effect_kind, NULL AS effect_state,
           NULL AS effect_resolution_outcome, NULL AS effect_resolution_reason_code,
           0 AS workflow_turn_count,
           0 AS superseded_turn_count, NULL AS assignment_id, NULL AS result_id,
           NULL AS result_status, NULL AS result_summary, 0 AS result_available,
           NULL AS delivery_status, 0 AS delivery_pending, NULL AS final_disposition,
           terminals.terminal_id AS diagnostic_id
    FROM interaction_terminals terminals
    WHERE terminals.runtime_lifecycle = 'recovery_required'
       OR terminals.runtime_operation_kind IS NOT NULL
), interaction_items AS MATERIALIZED (
    """
        + "\n    UNION ALL ".join(
            item_source(name)
            for kind, sources in _ITEM_SOURCES.items()
            if interaction_type is None or kind == interaction_type
            for name in sources
            if not (current_only and name == "known_wait_effect_item_rows")
        )
        + """
)
""",
        parameters,
    )


def _encode_cursor(payload: Dict[str, str]) -> str:
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode(
        "utf-8"
    )
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _decode_cursor(
    cursor: str, *, scope: str, legacy_view: Optional[Dict[str, str]]
) -> Dict[str, str]:
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        payload = json.loads(
            base64.b64decode(padded, altchars=b"-_", validate=True).decode("utf-8")
        )
    except (ValueError, RecursionError) as exc:
        raise ValueError("cursor is invalid") from exc
    if not isinstance(payload, dict):
        raise ValueError("cursor is invalid")
    expected = {"v": "2", "scope": scope}
    if payload.get("v") == "1" and legacy_view is not None:
        expected = {"v": "1", **legacy_view}
    if any(payload.get(key) != value for key, value in expected.items()):
        raise ValueError("cursor does not match this interaction view")
    if not all(
        isinstance(payload.get(key), str) and payload[key] for key in ("snapshot", "created", "id")
    ):
        raise ValueError("cursor is invalid")
    return {key: payload[key] for key in ("snapshot", "created", "id")}


def _iso(value: Any) -> Optional[str]:
    if isinstance(value, datetime):
        return value.isoformat()
    if value is None:
        return None
    return str(value).replace(" ", "T", 1)


def _interaction_dto(row: Dict[str, Any]) -> Dict[str, Any]:
    current = bool(row.get("is_current"))
    result_id = row.get("result_id")
    delivery_status = row.get("delivery_status")
    final_disposition = row.get("final_disposition")
    return {
        "id": row["interaction_id"],
        "interaction_type": row["interaction_type"],
        "task_type": row["task_type"],
        "source": {
            "kind": row["source_kind"],
            "terminal_id": row.get("source_terminal_id"),
            "target_terminal_id": row.get("target_terminal_id"),
        },
        "input_preview": row.get("input_preview") or None,
        "created_at": _iso(row.get("created_at")),
        "updated_at": _iso(row.get("updated_at")),
        "current": current,
        "queue": {
            "state": row.get("queue_state"),
            "wait_reason": row.get("wait_reason") if current else None,
            "admission_pending": current and bool(row.get("admission_pending")),
        },
        "workflow": {
            "id": row.get("workflow_id"),
            "turn_id": row.get("workflow_turn_id"),
            "status": row.get("workflow_status"),
            "reason": row.get("workflow_reason"),
            "turn_state": row.get("turn_state"),
            "turn_kind": row.get("turn_kind"),
            "provider_outcome_code": row.get("provider_outcome_code"),
            "provider_outcome_detail": row.get("provider_outcome_detail"),
            "effect_kind": row.get("effect_kind"),
            "effect_state": row.get("effect_state"),
            "effect_outcome": row.get("effect_resolution_outcome"),
            "effect_reason_code": row.get("effect_resolution_reason_code"),
            "turn_count": int(row.get("workflow_turn_count") or 0),
            "superseded_turn_count": int(row.get("superseded_turn_count") or 0),
        },
        "result": {
            "id": result_id,
            "status": row.get("result_status"),
            "summary": row.get("result_summary"),
            "available": bool(row.get("result_available")),
        },
        "delivery": {
            "status": delivery_status,
            "pending": current and bool(row.get("delivery_pending")),
            "acknowledged": bool(
                delivery_status and str(delivery_status).endswith("result_acknowledged")
            ),
        },
        "attempt": {
            "state": row.get("attempt_state"),
            "reason_code": row.get("attempt_reason_code"),
            "delivery_attempt_count": int(row.get("attempt_delivery_count") or 0),
            "recovery_attempt_count": int(row.get("attempt_recovery_count") or 0),
            "next_retry_at": _iso(row.get("attempt_next_retry_at")),
            "deadline_at": _iso(row.get("attempt_deadline_at")),
            "prompt_delivery_acknowledged": bool(row.get("attempt_delivery_acknowledged")),
            "provider_admitted": bool(row.get("attempt_provider_admitted")),
        },
        "final_disposition": final_disposition,
        "diagnostics": {
            "interaction_id": row["interaction_id"],
            "durable_id": row.get("diagnostic_id"),
            "assignment_id": row.get("assignment_id"),
        },
    }


def list_interactions(
    session_id: str,
    *,
    mode: str = "current",
    terminal_id: Optional[str] = None,
    limit: Optional[int] = None,
    cursor: Optional[str] = None,
    query: str = "",
    interaction_type: Optional[InteractionType] = None,
) -> Dict[str, Any]:
    """Return one cursor page from the durable interaction projection."""
    if mode not in {"current", "history"}:
        raise ValueError("mode must be current or history")
    if not session_id:
        raise ValueError("session_id is required")
    if len(query) > MAX_QUERY_LENGTH:
        raise ValueError(f"query must be at most {MAX_QUERY_LENGTH} characters")
    if interaction_type is not None and interaction_type not in _ITEM_SOURCES:
        raise ValueError("interaction_type is invalid")
    query = _fold(query.strip())
    filtered = bool(query or interaction_type)
    if filtered and mode != "history":
        raise ValueError("search is only available in history")
    default_limit = DEFAULT_CURRENT_PAGE_SIZE if mode == "current" else DEFAULT_HISTORY_PAGE_SIZE
    resolved_limit = default_limit if limit is None else limit
    _validate_limit(resolved_limit)
    # SQLAlchemy's SQLite DateTime adapter persists the canonical value with a
    # space separator.  Keep the comparison value in that same representation:
    # an ISO ``T`` sorts after every time on the same date and would otherwise
    # admit rows created later than this cursor snapshot.
    # Workflow timestamps in existing SQLite files use naive host-local time.
    snapshot = datetime.now().isoformat(sep=" ", timespec="microseconds")
    after = ""
    cursor_parameters: Dict[str, Any] = {}
    direction = "ASC" if mode == "current" else "DESC"
    comparison = ">" if mode == "current" else "<"
    view = {"mode": mode, "session_id": session_id, "terminal_id": terminal_id or ""}
    # Bind cursors to the view without embedding private query text or
    # unbounded escaped Unicode. Scope matching is not access control.
    scope = hashlib.sha256(
        json.dumps([view, query, interaction_type], sort_keys=True).encode()
    ).hexdigest()
    if cursor:
        decoded = _decode_cursor(cursor, scope=scope, legacy_view=None if filtered else view)
        snapshot = decoded["snapshot"]
        cursor_parameters.update({"cursor_created": decoded["created"], "cursor_id": decoded["id"]})
        after = (
            f" AND (created_at {comparison} :cursor_created "
            f"OR (created_at = :cursor_created AND interaction_id {comparison} :cursor_id))"
        )
    history_candidate_filter = None
    if mode == "history":
        history_candidate_filter = (
            " AND created_at <= :snapshot "
            "AND COALESCE(updated_at, created_at) <= :snapshot" + after
        )
        if query:
            # Apply search before each source's LIMIT. A sparse match can lie
            # many pages behind the newest item of that type.
            history_candidate_filter += (
                " AND threadcells_history_contains(:query, input_preview, result_summary,"
                " task_type, source_terminal_id, target_terminal_id)"
            )
            cursor_parameters["query"] = query
    cte, parameters = _projection_cte(
        [session_id],
        terminal_id,
        current_only=mode == "current",
        history_candidate_filter=history_candidate_filter,
        interaction_type=interaction_type,
    )
    parameters.update(cursor_parameters)
    parameters.update(
        {
            "is_current": 1 if mode == "current" else 0,
            "snapshot": snapshot,
            "page_limit": resolved_limit + 1,
        }
    )
    base_page = f""", base_page AS MATERIALIZED (
    SELECT * FROM interaction_items
    WHERE is_current = :is_current AND created_at <= :snapshot
      AND COALESCE(updated_at, created_at) <= :snapshot
), filtered AS MATERIALIZED (
    SELECT * FROM base_page WHERE 1 = 1{after}
), page AS (
    SELECT * FROM filtered
    ORDER BY created_at {direction}, interaction_id {direction}
    LIMIT :page_limit
)
"""
    deletion_meta = """, deletion_meta AS (
    SELECT CASE WHEN EXISTS (
      SELECT 1 FROM session_deletion_receipts receipt
      WHERE receipt.session_id = :interaction_session_0
        AND COALESCE(receipt.receipt_version, 1) >= 2
    ) THEN 1 ELSE 0 END AS hard_deleted
)
"""
    # Only Current Queue needs an exact count. Join the bounded page to its
    # attempt details in the same SQLite snapshot as delivery and queue state.
    total_sql = "(SELECT COUNT(*) FROM base_page)" if mode == "current" else "NULL"
    sql = cte + base_page + deletion_meta + f"""
SELECT page.*, {total_sql} AS total_count, deletion_meta.hard_deleted,
       attempt.state AS attempt_state, attempt.reason_code AS attempt_reason_code,
       attempt.delivery_attempt_count AS attempt_delivery_count,
       attempt.recovery_attempt_count AS attempt_recovery_count,
       attempt.recovery_next_retry_at AS attempt_next_retry_at,
       attempt.recovery_deadline_at AS attempt_deadline_at,
       attempt.prompt_delivery_acknowledged_at IS NOT NULL AS attempt_delivery_acknowledged,
       attempt.provider_admitted_at IS NOT NULL AS attempt_provider_admitted
FROM deletion_meta LEFT JOIN page ON 1 = 1
LEFT JOIN managed_attempt_lifecycle attempt ON attempt.assignment_id = page.assignment_id
ORDER BY page.created_at {direction}, page.interaction_id {direction}
"""
    database._ensure_terminal_ui_projection_schema()
    with database.SessionLocal() as db:
        if query:
            connection = db.connection().connection.driver_connection
            if not isinstance(connection, sqlite3.Connection):
                raise RuntimeError("History search requires a SQLite connection")
            connection.create_function(
                "threadcells_history_contains", 6, _history_contains, deterministic=True
            )
        rows = db.execute(text(sql), parameters).mappings().all()
    if rows and int(rows[0]["hard_deleted"] or 0):
        raise SessionInteractionsDeleted("SESSION_DELETED")
    total = int(rows[0]["total_count"] or 0) if mode == "current" else None
    fetched_rows = [dict(row) for row in rows if row["interaction_id"] is not None]
    has_more = len(fetched_rows) > resolved_limit
    page_rows = fetched_rows[:resolved_limit]
    items = [_interaction_dto(row) for row in page_rows]
    next_cursor = None
    if has_more:
        last = page_rows[-1]
        next_cursor = _encode_cursor(
            {
                "v": "2",
                "scope": scope,
                "snapshot": snapshot,
                "created": str(last["created_at"]),
                "id": str(last["interaction_id"]),
            }
        )
    return {
        "items": items,
        "total": total,
        "limit": resolved_limit,
        "next_cursor": next_cursor,
        "snapshot_at": snapshot.replace(" ", "T", 1),
    }


def list_session_current_queue_counts(session_ids: Iterable[str]) -> Dict[str, int]:
    """Count the exact same current interaction rows used by the drawer."""
    normalized = list(dict.fromkeys(str(value) for value in session_ids if value))
    if not normalized:
        return {}
    if len(normalized) > 100:
        raise ValueError("at most 100 session IDs may be counted")
    database._ensure_terminal_ui_projection_schema()
    cte, parameters = _projection_cte(normalized, current_only=True, counts_only=True)
    sql = cte + """
SELECT session_id, COUNT(*) AS current_queue_count
FROM interaction_items WHERE is_current = 1 GROUP BY session_id
"""
    with database.SessionLocal() as db:
        rows = db.execute(text(sql), parameters).mappings().all()
    counts = {session_id: 0 for session_id in normalized}
    counts.update({str(row["session_id"]): int(row["current_queue_count"]) for row in rows})
    return counts
