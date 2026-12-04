"""Property-based tests for job state transitions (design Properties 1 and 2)."""
import uuid

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

SETTINGS = settings(max_examples=100, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])


def _new_running_job(store):
    job_id = uuid.uuid4().hex
    store.create_job(job_id, "m", "d", "hybrid", 5, 42, [], 60)
    assert store.mark_running(job_id)
    return job_id


# Feature: hunt-api, Property 1: Cancel-requested jobs never transition to done
@SETTINGS
@given(cancel_before_terminal=st.booleans(), terminal_writer=st.sampled_from(["done", "cancelled", "failed"]))
def test_cancel_requested_never_done(db, cancel_before_terminal, terminal_writer):
    job_id = _new_running_job(db)
    if cancel_before_terminal:
        db.set_cancel_requested(job_id)
    assert db.transition_job(job_id, terminal_writer) is True
    final = db.get_job(job_id)["status"]
    if cancel_before_terminal:
        assert final != "done"
        assert final == ("failed" if terminal_writer == "failed" else "cancelled")
    else:
        assert final == terminal_writer


# Feature: hunt-api, Property 2: Terminal-state transitions are idempotent (first writer wins)
@SETTINGS
@given(statuses=st.lists(st.sampled_from(["done", "cancelled", "failed", "timeout"]), min_size=2, max_size=5))
def test_terminal_transition_idempotent(db, statuses):
    job_id = _new_running_job(db)
    assert db.transition_job(job_id, statuses[0]) is True
    for later in statuses[1:]:
        assert db.transition_job(job_id, later) is False
    assert db.get_job(job_id)["status"] == statuses[0]


def test_recovery_marks_interrupted_jobs_failed(db):
    running = _new_running_job(db)
    queued = uuid.uuid4().hex
    db.create_job(queued, "m", "d", "hybrid", 5, 42, [], 60)
    assert set(db.recover_interrupted_jobs()) == {running, queued}
    for job_id in (running, queued):
        job = db.get_job(job_id)
        assert job["status"] == "failed"
        assert job["error_message"] == "Server restarted; job did not complete"
