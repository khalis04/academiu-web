"""Stars, streaks and tiers. Mirrors App.getRankInfo in the frontend (the source of truth)."""


def tier_info(total_stars: int, tiers: list[dict]) -> dict:
    ordered = sorted(tiers, key=lambda tier: tier["min"])
    current = ordered[0]
    next_tier = ordered[1] if len(ordered) > 1 else None
    for index, tier in enumerate(ordered):
        if total_stars >= tier["min"]:
            current = tier
            next_tier = ordered[index + 1] if index + 1 < len(ordered) else None

    if next_tier is None:
        progress = 100
    else:
        span = next_tier["min"] - current["min"]
        progress = min(100, round((total_stars - current["min"]) / span * 100)) if span > 0 else 100

    return {
        "tier": current["name"],
        "next_tier": next_tier["name"] if next_tier else None,
        "progress_pct": progress,
    }


def score_drill(correct: int, total: int, pass_target: int) -> dict:
    """Returns score (0-100) and stars earned, matching QuestionGenerator.jsx."""
    score = round(correct / total * 100) if total > 0 else 0
    if score == 100:
        stars = 3
    elif score >= max(80, pass_target):
        stars = 2
    elif score >= pass_target:
        stars = 1
    else:
        stars = 0
    return {"score": score, "stars_earned": stars}


def apply_streaks(stars_earned: int, win_streak: int, loss_streak: int, win_trigger: int, loss_trigger: int) -> dict:
    """Ports App.handleCompleteDrill: returns the new streaks, star delta and event."""
    star_delta = stars_earned
    streak_event = None
    if stars_earned == 3:
        win_streak += 1
        loss_streak = 0
        if win_streak >= win_trigger:
            star_delta = stars_earned * 2
            streak_event = f"{win_trigger}+ Win Streak! Double Stars (+{star_delta} ★)"
    elif stars_earned > 0:
        win_streak = 0
        loss_streak = 0
    else:
        win_streak = 0
        loss_streak += 1
        if loss_streak >= loss_trigger:
            star_delta = -1
            loss_streak = 0
            streak_event = f"{loss_trigger}-Loss Streak Penalty (-1 ★)"
    return {
        "star_delta": star_delta,
        "streak_event": streak_event,
        "win_streak": win_streak,
        "loss_streak": loss_streak,
    }


def grade_answer(format: str, given: str, correct: str) -> bool:
    """MCQ compares letters; fill-in-the-blank compares trimmed, case-insensitive text."""
    if format == "FILL_BLANK":
        return given.strip().lower() == (correct or "").strip().lower()
    return given.strip().upper() == (correct or "").strip().upper()
