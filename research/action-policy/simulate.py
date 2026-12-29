"""Invented lists of actions and invented buyers. See PROTOCOL.md for every number."""

from dataclasses import dataclass

import numpy as np

N = 10  # MAX_ACTIONS in app/api/actions/route.ts
ATTENTION = 1 / np.arange(1, N + 1)  # P(the buyer looks at position k)
WEIGHTS = {"money": 35, "urgency": 35, "blocking": 30}  # lib/action-ranking.ts
TIER_LIMITS = [24999.99, 99999.99, 499999.99, 4999999.99]  # lib/procurement-policy.ts, EUR
SWAP = 0.2

KINDS = ["chase_rfq", "review_quotation", "decide_approval", "collect_quotation", "extend_link",
         "decide_offer", "ask_supplier", "find_alternatives", "compare_requests"]
# name in BLOCKING: (kind, blocking share, how common). The last number is assumed.
SITUATIONS = {
    "chase": ("chase_rfq", 0.3, 0.25), "unconfirmed": ("review_quotation", 0.7, 0.15), "conflict": ("review_quotation", 0.8, 0.05),
    "approval": ("decide_approval", 1, 0.12), "lapsing": ("decide_offer", 0.6, 0.08), "expiring": ("extend_link", 0.4, 0.07),
    "expired": ("extend_link", 0.6, 0.06), "collect": ("collect_quotation", 0.5, 0.07), "late": ("find_alternatives", 0.6, 0.05),
    "incomplete": ("ask_supplier", 0.5, 0.05), "duplicate": ("compare_requests", 0.4, 0.05),
}
EASE = {"extend_link": 1, "chase_rfq": 0.9, "ask_supplier": 0.8, "compare_requests": 0.5, "decide_approval": 0.4,
        "review_quotation": 0.3, "collect_quotation": 0.3, "decide_offer": 0.2, "find_alternatives": 0.1}

A, B, C = (0.40, 0.30, 0.30), (0.10, 0.70, 0.20), (0.60, 0.30, 0.10)
# weights before and after half of the log
WORLDS = {"a": (A, A), "b": (B, B), "c": (C, C), "d1": (A, B), "d2": (B, A), "e": (B, B), "f": (A, A)}


@dataclass
class Lists:
    money: np.ndarray
    urgency: np.ndarray
    blocking: np.ndarray
    delay: np.ndarray
    amount: np.ndarray
    kind: np.ndarray
    age: np.ndarray

    def __getitem__(self, rows):
        return Lists(**{k: v[rows] for k, v in vars(self).items()})


def draw_lists(rng, n):
    shape = (n, N)
    names = list(SITUATIONS)
    s = rng.choice(len(names), shape, p=[SITUATIONS[x][2] for x in names])
    is_ = {x: s == i for i, x in enumerate(names)}
    age = rng.exponential(6, shape) + 5 * (is_["chase"] | is_["expiring"] | is_["expired"])
    own = np.floor(age) / 14
    own = np.where(is_["lapsing"], 1 - rng.integers(0, 8, shape) / 8, own)
    own = np.where(is_["expiring"], 1 - rng.integers(0, 6, shape) / 6, own)
    own = np.where(is_["expired"], 1, own)
    own = np.where(is_["late"], np.floor(1 + rng.exponential(8, shape)) / 14, own)
    delivery = np.where(rng.random(shape) < 0.5, 1 - rng.integers(-5, 61, shape) / 30, 0)
    amount = rng.lognormal(np.log(20000), 1.6, shape)
    amount = np.where(rng.random(shape) < 0.05, np.nan, amount)
    level = np.where(np.isnan(amount), 3, np.searchsorted(TIER_LIMITS, amount) + 2)
    return Lists(
        money=(level - 2) / 4,
        urgency=np.clip(np.maximum(own, delivery), 0, 1),
        blocking=np.array([SITUATIONS[x][1] for x in names], float)[s],
        delay=rng.beta(2, 5, shape),
        amount=np.nan_to_num(amount, nan=20000),
        kind=np.array([KINDS.index(SITUATIONS[x][0]) for x in names])[s],
        age=age,
    )


# ── Policies without learning: each returns a value to sort by, highest first ──

def rule_points(money, urgency, blocking):
    """The score of rankActions. floor(x + 0.5) is JavaScript's Math.round."""
    return sum(np.floor(np.asarray(x) * w + 0.5) for x, w in zip((money, urgency, blocking), WEIGHTS.values()))


def rules(x):
    return rule_points(x.money, x.urgency, x.blocking) + x.age * 1e-4  # equal points: longest wait first


def delay_times_value(x):
    return x.delay * (4 * x.money + 1)


def order(scores):
    """Position (0 is the top) of each action."""
    return np.argsort(np.argsort(-scores, axis=-1, kind="stable"), axis=-1)


# ── Buyers ──

def raw_utility(x, world, w):
    first = 3 * x.money * x.delay if world == "c" else x.money
    return w[0] * first + w[1] * x.urgency + w[2] * x.blocking


POPULATION = draw_lists(np.random.default_rng(12345), 5000)
EASE_SHARE = np.array([EASE[k] for k in KINDS], float)


class Buyer:
    def __init__(self, world, rng=None):
        """With `rng`, the weights are drawn around the centre. Without, they are the centre."""
        self.world = world
        before, after = WORLDS[world]
        draw = (lambda w: rng.dirichlet(200 * np.array(w))) if rng else np.array
        self.weights = [draw(before)]
        self.weights.append(self.weights[0] if before == after else draw(after))
        self.population = [np.sort(raw_utility(POPULATION, world, w).ravel()) for w in self.weights]

    def utility(self, x, phase=1):
        p = self.population[phase]
        return (raw_utility(x, self.world, self.weights[phase]) - p.mean()) / p.std()

    def percentile(self, x):
        return np.searchsorted(self.population[1], raw_utility(x, self.world, self.weights[1])) / self.population[1].size

    def act_if_seen(self, x, position, phase=1):
        """P(acts | looks). Position matters only for the buyer with trust bias."""
        u = self.utility(x, phase)
        if self.world == "f":
            all_ = EASE_SHARE[POPULATION.kind]
            u = (EASE_SHARE[x.kind] - all_.mean()) / all_.std()
        r = 0.1 + 0.8 / (1 + np.exp(-1.5 * u))
        trust = 0.6 * ATTENTION[position] if self.world == "e" else 0
        return trust + (1 - trust) * r

    def act(self, x, position, phase=1):
        return ATTENTION[position] * self.act_if_seen(x, position, phase)

    def respond(self, rng, x, position, phase=1):
        """What the log holds: acted, dismissed. An action with neither may not have been seen."""
        seen = rng.random(position.shape) < ATTENTION[position]
        acted = seen & (rng.random(position.shape) < self.act_if_seen(x, position, phase))
        dismissed = seen & ~acted & (rng.random(position.shape) < 0.3)
        return acted, dismissed


# ── Neighbour swaps ──

def swap_neighbours(rng, position, p=SWAP):
    """A fair coin picks the pairs (1,2)(3,4).. or (2,3)(4,5).., then each pair is swapped with probability p."""
    offset = rng.integers(0, 2, (len(position), 1))
    pair = (position + offset) // 2  # also numbers the lone places at both ends
    first = 2 * pair - offset
    whole = (first >= 0) & (first + 1 < N)
    swapped = np.take_along_axis(rng.random((len(position), N // 2 + 1)) < p, pair, 1) & whole
    return np.where(swapped, 2 * first + 1 - position, position), offset


def swap_propensity(p=SWAP):
    """[i, k] = P(the action the rules put at i is shown at k)."""
    out = np.zeros((N, N))
    for i in range(N - 1):
        out[i, i + 1] = out[i + 1, i] = p / 2
    np.fill_diagonal(out, 1 - out.sum(1))
    return out
