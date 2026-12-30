import re
from itertools import product
from pathlib import Path

import numpy as np
import pytest

import policies as p
import simulate as s

RANKER = (Path(__file__).parents[2] / "lib" / "action-ranking.ts").read_text(encoding="utf-8")


def test_constants_match_the_app():
    weights = re.search(r"WEIGHTS = \{(.*?)\}", RANKER)[1]
    assert {k: int(v) for k, v in re.findall(r"(\w+): (\d+)", weights)} == s.WEIGHTS
    blocking = re.search(r"const BLOCKING = \{(.*?)\n\}", RANKER, re.S)[1]
    assert {k: float(v) for k, v in re.findall(r"(\w+): \[([\d.]+),", blocking)} == {k: v[1] for k, v in s.SITUATIONS.items()}


@pytest.mark.parametrize("shares, score", [
    # Real output of rankActions on evals/actions: 01, 03, 09, 11, 12, 17, 23 and 26.
    ((0.25, 4 / 14, 1), 49), ((0.75, 6 / 14, 0.8), 65), ((0.25, 4 / 14, 0.7), 40), ((0.75, 5 / 6, 0.4), 67),
    ((0, 0.9, 1), 62), ((0.25, 1, 0.6), 62), ((0.75, 2 / 14, 1), 61), ((0.75, 5 / 14, 0.3), 48),
])
def test_rule_points_match_the_app(shares, score):
    assert s.rule_points(*shares) == score


def test_equal_points_put_the_longest_wait_first():
    x = s.draw_lists(np.random.default_rng(0), 1)
    x.money[:], x.urgency[:], x.blocking[:] = 0.5, 0.5, 0.5
    assert (s.order(s.rules(x)) == s.order(x.age)).all()


def test_factors_stay_in_the_range_of_the_app():
    x = s.draw_lists(np.random.default_rng(0), 2000)
    assert set(np.unique(x.money)) == {0, 0.25, 0.5, 0.75, 1}
    assert x.urgency.min() == 0 and x.urgency.max() == 1


@pytest.mark.parametrize("world", ["b", "e", "f"])
def test_clicks_match_the_closed_form(world):
    x = s.draw_lists(np.random.default_rng(1), 1)[np.zeros(60000, int)]
    position = np.tile(s.order(s.rules(x[:1])), (60000, 1))
    buyer = s.Buyer(world)
    acted, dismissed = buyer.respond(np.random.default_rng(2), x, position)
    act, seen = buyer.act(x[:1], position[:1])[0], s.ATTENTION[position[0]]
    np.testing.assert_allclose(acted.mean(0), act, atol=0.009)
    np.testing.assert_allclose(dismissed.mean(0), 0.3 * (seen - act), atol=0.009)


def test_swap_propensity_matches_the_swaps():
    start = np.tile(np.arange(s.N), (100000, 1))
    shown, _ = s.swap_neighbours(np.random.default_rng(3), start)
    assert (np.sort(shown, 1) == start).all()  # still a list
    seen = np.stack([(shown == k).mean(0) for k in range(s.N)], 1)
    np.testing.assert_allclose(seen, s.swap_propensity(), atol=0.006)
    np.testing.assert_allclose(s.swap_propensity().sum(0), 1)


def test_ips_and_doubly_robust_are_unbiased_by_enumeration():
    """Two actions, order swapped with probability 0.3, all four click outcomes: the mean of the estimate is exact."""
    act = np.array([[0.7, 0.2], [0.5, 0.4]])  # [action, position]
    target = np.array([[1, 0]])
    truth = act[0, 1] + act[1, 0]
    wrong_q = np.array([[0.9, 0.9], [0.1, 0.3]])
    means = {"ips": 0, "wrong model": 0}
    for logged, chance in (([[0, 1]], 0.7), ([[1, 0]], 0.3)):
        logged, share = np.array(logged), np.full((1, 2), chance)
        for clicks in product((0, 1), repeat=2):
            q = act[[0, 1], logged[0]]
            weight = chance * np.prod(np.where(clicks, q, 1 - q))
            y = np.array([clicks])
            with np.errstate(all="ignore"), pytest.warns(RuntimeWarning):  # one list has no standard error
                means["ips"] += weight * p.ips(y, logged, target, share)[0]
                means["wrong model"] += weight * p.doubly_robust(y, logged, target, share, wrong_q[[0, 1], logged[0]][None], wrong_q[[0, 1], target[0]][None])[0]
    assert means["ips"] == pytest.approx(truth) and means["wrong model"] == pytest.approx(truth)


def _swapped_log(n, seed=4, world="b"):
    rng = np.random.default_rng(seed)
    x, buyer = s.draw_lists(rng, n), s.Buyer(world)
    by_rules = s.order(s.rules(x))
    logged, offset = s.swap_neighbours(rng, by_rules)
    return x, buyer, by_rules, logged, offset, buyer.respond(rng, x, logged)[0]


def test_doubly_robust_with_a_perfect_model_needs_no_support():
    x, buyer, by_rules, _, _, _ = _swapped_log(20000)
    acted, _ = buyer.respond(np.random.default_rng(5), x, by_rules)
    target = s.order(x.urgency)  # the log never varied, so most of these places were never tried
    truth = buyer.act(x, target).sum(1).mean()
    one = np.ones(target.shape)
    estimate, error = p.doubly_robust(acted, by_rules, target, one, buyer.act(x, by_rules), buyer.act(x, target))
    assert abs(estimate - truth) < 4 * error
    assert abs(p.ips(acted, by_rules, target, one)[0] - truth) > 0.3  # and this is what goes wrong without it


def test_snips_without_weights_is_the_plain_mean():
    _, _, by_rules, _, _, acted = _swapped_log(500)
    one = np.ones(acted.shape)
    np.testing.assert_allclose(p.snips(acted, by_rules, by_rules, one), p.ips(acted, by_rules, by_rules, one))


def test_attention_curve_is_recovered_from_swaps():
    _, _, by_rules, logged, offset, acted = _swapped_log(200000)
    np.testing.assert_allclose(p.attention_curve(acted, by_rules, logged, offset, s.SWAP), s.ATTENTION, rtol=0.12)


def test_gradient_is_the_slope_of_the_loss():
    """Same discounts, so the loss is sum over clicked i and any j of weight x |change in DCG| x log(1 + exp(sj - si))."""
    rng = np.random.default_rng(11)
    scores, weight = rng.normal(size=(3, s.N)), rng.random((3, s.N)) * (rng.random((3, s.N)) < 0.4)
    d = p.DISCOUNT[s.order(scores)]
    loss = lambda v: (weight[:, :, None] * np.abs(d[:, :, None] - d[:, None, :]) * np.log1p(np.exp(v[:, None, :] - v[:, :, None]))).sum()
    g, _ = p.pairwise_gradient(scores, weight)
    for i, j in np.ndindex(*scores.shape):
        step = np.zeros(scores.shape)
        step[i, j] = 1e-5
        assert (loss(scores + step) - loss(scores - step)) / 2e-5 == pytest.approx(g[i, j], abs=1e-6)


def test_correction_makes_the_loss_unbiased():
    """Weighted by 1 / P(looked), the mean gradient equals the one of a buyer who looks at everything."""
    n = 200000
    x = s.draw_lists(np.random.default_rng(6), 1)[np.zeros(n, int)]
    position, buyer = s.order(s.rules(x)), s.Buyer("b")
    acted, _ = buyer.respond(np.random.default_rng(7), x, position)
    scores = np.random.default_rng(8).normal(size=(1, s.N))
    everything = p.pairwise_gradient(scores, buyer.act_if_seen(x[:1], position[:1]))[0][0]
    # The gradient is linear in the weights, so the gradient of the mean is the mean gradient.
    corrected = p.pairwise_gradient(scores, (acted / s.ATTENTION[position]).mean(0)[None])[0][0]
    np.testing.assert_allclose(corrected, everything, atol=0.03)


@pytest.mark.parametrize("learn", [
    lambda *log: p.logistic_raw(*log, C=1), lambda *log: p.logistic_decided(*log, C=1),
    lambda *log: p.lambdamart(*log, corrected=True, leaves=4, trees=50, min_leaf=10),
])
def test_learners_find_an_obvious_preference_and_repeat(learn):
    rng = np.random.default_rng(9)
    x = s.draw_lists(rng, 500)
    position = s.order(rng.random(x.money.shape))
    good = x.urgency > 0.5
    log = p.features(x), position, good, ~good
    scores = learn(*log)(p.features(x))
    assert scores[good].mean() > scores[~good].mean() + 0.5
    assert (scores == learn(*log)(p.features(x))).all()


def test_thompson_learns_the_linear_weights():
    rng = np.random.default_rng(10)
    model, beta = p.Thompson(3, 0.3), np.array([0.6, 0.2, 0.1])
    for _ in range(3000):
        F = rng.random((s.N, 3))
        position = s.order(F @ model.draw(rng))
        model.update(F, position, rng.random(s.N) < s.ATTENTION[position] * (F @ beta))
    np.testing.assert_allclose(model.mean(), beta, atol=0.08)
