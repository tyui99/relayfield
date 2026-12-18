from adaptive_desktop.intent import Control, selection_progress
from adaptive_desktop.progress import Observation, Progress, ProgressTracker


def test_progress_distinguishes_state_change_from_goal_progress():
    tracker = ProgressTracker()
    assert tracker.observe(Observation(("a",), 2)) == Progress.UNKNOWN
    tracker.record(("click", "x"))
    assert tracker.tried(("click", "x"))
    assert tracker.observe(Observation(("b",), 1)) == Progress.ADVANCED
    assert not tracker.tried(("click", "x"))
    assert tracker.observe(Observation(("a",), 2)) == Progress.REGRESSED
    assert tracker.tried(("click", "x"))


def test_cycle_without_known_goal():
    tracker = ProgressTracker()
    assert tracker.observe(Observation(("a",))) == Progress.UNKNOWN
    assert tracker.observe(Observation(("b",))) == Progress.CHANGED
    assert tracker.observe(Observation(("b",))) == Progress.NO_CHANGE
    assert tracker.observe(Observation(("a",))) == Progress.REVISITED


def test_exact_selection_only_acts_on_mismatch_then_submit():
    controls = [Control("checkbox", "One", "unchecked"),
                Control("checkbox", "Two", "checked"),
                Control("button", "Submit", "")]
    assert selection_progress("Select One and click Submit.", controls) == (2, 0)
    controls[0] = Control("checkbox", "One", "checked")
    assert selection_progress("Select One and click Submit.", controls) == (1, 1)
    controls[1] = Control("checkbox", "Two", "unchecked")
    assert selection_progress("Select One and click Submit.", controls) == (0, 2)
    assert selection_progress("Select Three and click Submit.", controls) is None
    assert selection_progress("Select words similar to One and click Submit.", controls) is None
