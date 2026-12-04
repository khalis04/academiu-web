from app.scoring import apply_streaks, grade_answer, score_drill


def test_score_drill_stars():
    assert score_drill(10, 10, 60) == {"score": 100, "stars_earned": 3}
    assert score_drill(8, 10, 60) == {"score": 80, "stars_earned": 2}
    assert score_drill(6, 10, 60) == {"score": 60, "stars_earned": 1}
    assert score_drill(5, 10, 60) == {"score": 50, "stars_earned": 0}


def test_score_drill_custom_pass_target():
    assert score_drill(7, 10, 70) == {"score": 70, "stars_earned": 1}
    assert score_drill(8, 10, 70) == {"score": 80, "stars_earned": 2}


def test_apply_streaks_three_star_builds_streak():
    assert apply_streaks(3, 0, 0, 5, 2) == {
        "star_delta": 3, "streak_event": None, "win_streak": 1, "loss_streak": 0,
    }


def test_apply_streaks_double_stars():
    result = apply_streaks(3, 4, 0, 5, 2)
    assert result["star_delta"] == 6
    assert result["win_streak"] == 5
    assert "Double Stars" in result["streak_event"]


def test_apply_streaks_pass_resets_streaks():
    result = apply_streaks(2, 3, 0, 5, 2)
    assert result["star_delta"] == 2
    assert result["win_streak"] == 0
    assert result["loss_streak"] == 0


def test_apply_streaks_loss_penalty():
    result = apply_streaks(0, 0, 1, 5, 2)
    assert result["star_delta"] == -1
    assert result["loss_streak"] == 0
    assert "Penalty" in result["streak_event"]


def test_grade_answer():
    assert grade_answer("MCQ", " b ", "B") is True
    assert grade_answer("MCQ", "C", "B") is False
    assert grade_answer("FILL_BLANK", "  Answer ", "answer") is True
    assert grade_answer("FILL_BLANK", "wrong", "answer") is False
