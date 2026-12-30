"""The learners, and the estimators that judge a new order from old logs."""

import lightgbm as lgb
import numpy as np
from sklearn.linear_model import LogisticRegression

from simulate import ATTENTION, KINDS, N, order

ATTENTION_SHARE = ATTENTION / ATTENTION.sum()
DISCOUNT = 1 / np.log2(np.arange(N) + 2)


def features(x):
    return np.concatenate([np.stack([x.money, x.urgency, x.blocking, x.delay, np.log10(x.amount) - 4.3], -1), np.eye(len(KINDS))[x.kind]], -1)


# ── Learners: each returns a function from features to a value to sort by ──

def _logistic(X, y, C):
    if y.min() == y.max():  # nothing to learn from a log with one kind of outcome
        return lambda F: np.zeros(F.shape[:-1])
    model = LogisticRegression(alpha=1 / C, max_iter=500).fit(X, y)
    return lambda F: F @ model.coef_[0]


def logistic_raw(F, position, acted, dismissed, C):
    return _logistic(F.reshape(-1, F.shape[-1]), acted.ravel(), C)


def logistic_decided(F, position, acted, dismissed, C):
    decided = acted | dismissed
    return _logistic(F[decided], acted[decided], C)


def pairwise_gradient(scores, weight):
    """Each clicked action (weight > 0) is pushed above every other one, times the change in DCG.

    With weight = click / P(looked), the expected loss equals the one with every action looked at.
    """
    lists, clicked = np.nonzero(weight)
    discount = DISCOUNT[order(scores)]
    own = lambda v: v[lists, clicked][:, None]
    pull = own(weight) * np.abs(own(discount) - discount[lists])
    p = 1 / (1 + np.exp(np.clip(own(scores) - scores[lists], -50, 50)))
    g, h = np.zeros(scores.shape), np.zeros(scores.shape)
    for total, push, sign in ((g, pull * p, -1), (h, pull * p * (1 - p), 1)):
        np.add.at(total, lists, push)
        np.add.at(total, (lists, clicked), sign * push.sum(1))
    return g, h


def lambdamart(F, position, acted, dismissed, corrected, leaves, trees, min_leaf):
    weight = acted / ATTENTION[position] if corrected else acted.astype(float)

    def objective(scores, _):
        g, h = pairwise_gradient(scores.reshape(-1, N), weight)
        return g.ravel(), h.ravel()

    X = F.reshape(-1, F.shape[-1])
    params = {"objective": objective, "num_leaves": leaves, "min_data_in_leaf": min(min_leaf, len(X) // 10), "learning_rate": 0.05,
              "num_threads": 1, "verbose": -1, "seed": 0, "deterministic": True}
    model = lgb.train(params, lgb.Dataset(X, acted.ravel().astype(float)), trees)
    return lambda F: model.predict(F.reshape(-1, F.shape[-1]), num_threads=1).reshape(F.shape[:-1])


class Thompson:
    """Bayesian linear regression of the click on P(looked) x features."""

    def __init__(self, d, scale):
        self.precision, self.b, self.scale = np.eye(d), np.zeros(d), scale

    def draw(self, rng):
        L = np.linalg.cholesky(self.precision)
        return np.linalg.solve(L.T, np.linalg.solve(L, self.b) + self.scale * rng.standard_normal(len(self.b)))

    def update(self, F, position, acted, noise=0.2):
        Z = F * ATTENTION[position][:, None]
        self.precision += Z.T @ Z / noise
        self.b += Z.T @ acted / noise

    def mean(self):
        return np.linalg.solve(self.precision, self.b)


# ── Judging a new order from old logs. Each returns (estimate, standard error) of the acts per list ──

def _mean(v):
    return v.mean(), v.std(ddof=1) / np.sqrt(len(v))


def ips(acted, logged, target, propensity):
    """`propensity` = P(the logging policy shows this action at its logged position)."""
    return _mean((acted * (logged == target) / propensity).sum(1))


def snips(acted, logged, target, propensity):
    weight = (logged == target) / propensity
    v = np.zeros(len(acted))
    total = 0.0
    for k in range(N):
        at = logged == k
        w, y = (weight * at).sum(1), (acted * at).sum(1)
        if w.sum() == 0:
            continue  # the new order never agrees with the log here: this position counts as 0
        rate = (w * y).sum() / w.sum()
        total += rate
        v += w * (y - rate) / w.mean()
    return total, v.std(ddof=1) / np.sqrt(len(v))


def doubly_robust(acted, logged, target, propensity, q_logged, q_target):
    return _mean((q_target + (logged == target) / propensity * (acted - q_logged)).sum(1))


def click_model(F, acted, logged, target):
    """Cross-fitted P(act | features, position) at the logged and at the target positions."""
    with_position = lambda position: np.concatenate([F, np.log(position + 1)[..., None]], -1)
    X, T = with_position(logged), with_position(target)
    q_logged, q_target = np.zeros(acted.shape), np.zeros(acted.shape)
    fold = np.arange(len(F)) % 2
    for f in (0, 1):
        model = LogisticRegression(alpha=1, max_iter=500).fit(X[fold != f].reshape(-1, X.shape[-1]), acted[fold != f].ravel())
        for q, Z in ((q_logged, X), (q_target, T)):
            q[fold == f] = model.predict_proba(Z[fold == f].reshape(-1, Z.shape[-1]))[:, 1].reshape(-1, N)
    return q_logged, q_target


def attention_curve(acted, by_rules, logged, offset, p):
    """P(looks at k) / P(looks at 1), from the clicks inside the pairs that could be swapped.

    Both actions of a pair visit both places, so after weighting only the place differs.
    """
    curve = np.ones(N)
    for k in range(N - 1):
        rows = offset[:, 0] == k % 2  # lists where places k and k+1 formed a pair
        weighted = acted[rows] / np.where(logged[rows] == by_rules[rows], 1 - p, p)
        here, below = (weighted[logged[rows] == j].sum() for j in (k, k + 1))
        curve[k + 1] = curve[k] * below / here if here else np.nan
    return curve
