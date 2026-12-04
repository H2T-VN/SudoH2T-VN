"""Property tests for derived HuntRun fields."""
from hypothesis import given
from hypothesis import strategies as st

from api.serialization import compute_failures_over_inference, compute_tpe_narrowing, compute_transform_priority

TRIAL = st.fixed_dictionaries({
    "query_index": st.integers(min_value=0, max_value=1000),
    "action": st.sampled_from(["brightness", "blur", "noise", "jpeg"]),
    "severity": st.floats(min_value=0.0, max_value=1.0, allow_nan=False),
    "failure_status": st.sampled_from(["candidate", "confirmed_failure", "not_failed", "invalid"]),
})


# Feature: hunt-api, derived field: failures_over_inference is non-decreasing and ends at the failure count
@given(trials=st.lists(TRIAL, max_size=200))
def test_failures_over_inference_monotone(trials):
    result = compute_failures_over_inference(trials)
    assert len(result) == len(trials)
    assert all(b >= a for a, b in zip(result, result[1:]))
    expected = sum(t["failure_status"] in ("candidate", "confirmed_failure") for t in trials)
    assert (result[-1] if result else 0) == expected


# Feature: hunt-api, derived field: transform_priority frequencies sum to 1
@given(trials=st.lists(TRIAL, min_size=1, max_size=500))
def test_transform_priority_sums_to_one(trials):
    result = compute_transform_priority(trials)
    assert abs(sum(item["priority"] for item in result) - 1.0) < 1e-6


@given(trials=st.lists(TRIAL, max_size=100))
def test_tpe_narrowing_sorted_by_step(trials):
    steps = [item["step"] for item in compute_tpe_narrowing(trials)]
    assert steps == sorted(steps)
